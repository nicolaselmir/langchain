import { ChatMistralAI } from "@langchain/mistralai";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { RunnableSequence, RunnableLambda } from "@langchain/core/runnables";
import { getVectorStore } from "../../vectorstore/supabase.js";
import { getPromptTemplate, getPersonality } from "./prompts.js";
import { formatDocs } from "../../utils/format.js";
import { config } from "../../config/env.js";
import { analyzeQuestion } from "../analysis/index.js";

export async function createAgent(supabaseClient, embeddings, memory = null) {
  const vectorStore = getVectorStore(embeddings, supabaseClient);

  const llm = new ChatMistralAI({
    model: config.mistral.model,
    temperature: config.mistral.temperature,
  });

  // Configure retriever with k documents
  const retriever = vectorStore.asRetriever({
    k: config.documents.k,
  });

  // Use conversation history if memory is provided
  const includeHistory = memory !== null;
  const prompt = getPromptTemplate(includeHistory);

  // Helper function to get chat history (used as fallback)
  const getChatHistory = async () => {
    if (!includeHistory || !memory) return "";
    try {
      const recentMessages = await memory.getHistoryAsText(10);
      if (recentMessages.length > 0) {
        return `Previous conversation:\n${recentMessages.join("\n")}\n\n`;
      }
      return "";
    } catch (error) {
      console.warn("Could not load conversation history:", error.message);
      return "";
    }
  };

  // Helper to clean up unprofessional terms from LLM responses
  const cleanUnprofessionalTerms = (text) => {
    if (!text || typeof text !== "string") return text;

    // Replace technical terms with professional alternatives
    let cleaned = text;

    // Patterns to replace with professional alternatives
    const replacements = [
      // "context provided" / "provided context" variations
      [
        /the context provided does not contain/gi,
        "I don't have information about",
      ],
      [/the context provided/gi, "I"],
      [/provided context/gi, "my knowledge"],
      [/context provided/gi, "my knowledge"],
      [/context does not contain/gi, "I don't have information about"],
      [/the context/gi, "my knowledge"],

      // "documentation" variations
      [/based on the documentation/gi, "based on what I know"],
      [/the documentation/gi, "my knowledge"],
      [/documentation provided/gi, "my knowledge"],
      [/in the documentation/gi, "in my knowledge"],
      [/from the documentation/gi, "from my knowledge"],
      [/based on the context/gi, "based on what I know"],
      [/can only provide information based on/gi, "can help with"],

      // Common unprofessional phrases
      [/I'm sorry for any confusion/gi, "I apologize"],
      [
        /but I can only provide information based on the (documentation|context|provided context)/gi,
        "but I can help with",
      ],
      [
        /If you have any questions related to the provided (context|documentation)/gi,
        "If you have any questions about",
      ],
      [/such as using/gi, "such as questions about using"],
    ];

    replacements.forEach(([pattern, replacement]) => {
      cleaned = cleaned.replace(pattern, replacement);
    });

    return cleaned;
  };

  // Helper to parse JSON response
  const parseJSONResponse = (text) => {
    try {
      // Try to extract JSON from the response (in case there's extra text)
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);

        // Clean up the answer field - JSON.parse should handle \n, but handle double-escaping
        if (parsed.answer && typeof parsed.answer === "string") {
          // Handle double-escaped newlines (\\n in the string after JSON parsing)
          while (parsed.answer.includes("\\n")) {
            parsed.answer = parsed.answer.replace(/\\n/g, "\n");
          }
          // Handle escaped backticks
          while (parsed.answer.includes("\\`")) {
            parsed.answer = parsed.answer.replace(/\\`/g, "`");
          }
          // Handle other escaped characters
          parsed.answer = parsed.answer.replace(/\\"/g, '"');
          parsed.answer = parsed.answer.replace(/\\'/g, "'");
          parsed.answer = parsed.answer.replace(/\\r/g, "\r");
          parsed.answer = parsed.answer.replace(/\\t/g, "\t");
          // Handle double backslashes (but preserve actual backslashes in code)
          parsed.answer = parsed.answer.replace(/\\\\/g, "\\");

          // CRITICAL: Clean up unprofessional terms like "context" and "documentation"
          parsed.answer = cleanUnprofessionalTerms(parsed.answer);

          // Clean up any leading/trailing whitespace but preserve internal formatting
          parsed.answer = parsed.answer.trim();
        }

        return parsed;
      }
      // If no JSON found, return structured response with the text as answer
      const cleanedText = cleanUnprofessionalTerms(text);
      return {
        answer: cleanedText,
        sources: [],
        confidence: "medium",
      };
    } catch (error) {
      // If JSON parsing fails, return structured response with raw text
      const cleanedText = cleanUnprofessionalTerms(text);
      return {
        answer: cleanedText,
        sources: [],
        confidence: "medium",
        error: "Failed to parse JSON response",
      };
    }
  };

  // Helper to check if retrieved context is relevant
  const checkContextRelevance = async (question) => {
    try {
      // Get documents with similarity scores
      const docsWithScores = await vectorStore.similaritySearchWithScore(
        question,
        config.documents.k
      );

      // Check if we have any documents with sufficient similarity
      if (docsWithScores.length === 0) {
        return {
          isRelevant: false,
          message: "No relevant documentation found.",
        };
      }

      // Check the highest similarity score (first result is usually best)
      const highestScore = docsWithScores[0][1];

      // For cosine similarity, higher is better (typically 0-1 range)
      // For distance-based, lower is better, so we might need to adjust
      // Mistral embeddings use cosine similarity, so higher scores = more similar
      const similarityThreshold = config.documents.similarityThreshold;

      if (highestScore < similarityThreshold) {
        return {
          isRelevant: false,
          message:
            "The question appears to be outside the scope of the available documentation.",
        };
      }

      return { isRelevant: true };
    } catch (error) {
      console.warn("Error checking context relevance:", error.message);
      // If check fails, proceed anyway
      return { isRelevant: true };
    }
  };

  // Define analysis function separately to ensure it's properly scoped
  const runAnalysis = async (input) => {
    console.log(
      "🔍 ANALYSIS FUNCTION CALLED. Input:",
      input ? Object.keys(input) : "null"
    );

    const absoluteFallback = {
      withinPurpose: true,
      reason: "Analysis execution error",
      intent: "other",
      keywords: [],
      clarity: "medium",
      needsClarification: false,
    };

    try {
      if (!input || !input.question) {
        console.warn("⚠️ Analysis: No question in input");
        return absoluteFallback;
      }

      // Get chat history if available (for context-aware analysis)
      let chatHistory = null;
      if (includeHistory && memory) {
        try {
          const recentMessages = await memory.getHistoryAsText(10);
          if (recentMessages && recentMessages.length > 0) {
            chatHistory = `Previous conversation:\n${recentMessages.join(
              "\n"
            )}\n\n`;
            console.log("🔍 Analysis: Including chat history for context");
          }
        } catch (error) {
          console.warn(
            "⚠️ Analysis: Could not load chat history:",
            error.message
          );
        }
      }

      console.log("🔍 Calling analyzeQuestion with LLM...");
      // Use LLM-based analysis so AI can determine purpose/off-topic dynamically
      // Pass chat history for better context understanding (follow-up questions, pronouns, etc.)
      const result = await analyzeQuestion(input.question, chatHistory);
      console.log("🔍 analyzeQuestion returned. Type:", typeof result);

      if (!result || typeof result !== "object") {
        console.error("❌ Invalid result type:", typeof result);
        return absoluteFallback;
      }

      if (result.withinPurpose === undefined) {
        result.withinPurpose = true;
      }

      console.log("✅ Analysis successful");
      return result;
    } catch (error) {
      console.error("❌ Analysis error:", error.message);
      return absoluteFallback;
    }
  };

  const chain = RunnableSequence.from([
    {
      // Analysis chain: Check purpose, detect intent, assess clarity
      analysis: runAnalysis,
      relevanceCheck: async (input) => {
        // Check if question is out of context (similarity-based)
        return await checkContextRelevance(input.question);
      },
      context: async (input) => {
        // NOTE: This runs in PARALLEL with 'analysis' and 'relevanceCheck'
        // So we CANNOT check input.analysis or input.relevanceCheck here!
        // Those will be available in the NEXT step after parallel execution completes.

        // Always retrieve context - we'll filter it in the next step based on analysis results
        try {
          console.log(
            "🔍 Context: Retrieving documents for question:",
            input.question?.substring(0, 50)
          );
          const docs = await retriever.invoke(input.question);
          const formatted = formatDocs(docs);
          console.log("🔍 Context: Retrieved", docs.length, "documents");
          return formatted;
        } catch (error) {
          console.warn("Error retrieving context:", error.message);
          return ""; // Return empty string on error
        }
      },
      question: (input) => input.question,
      chat_history: async (input) => {
        // CRITICAL: When includeHistory is true, the template REQUIRES chat_history
        // We MUST return a string (even if empty) or LangChain will throw an error
        if (includeHistory) {
          // If memory exists, try to get history
          if (memory) {
            try {
              const recentMessages = await memory.getHistoryAsText(10);
              if (recentMessages && recentMessages.length > 0) {
                return `Previous conversation:\n${recentMessages.join(
                  "\n"
                )}\n\n`;
              }
            } catch (error) {
              // If memory fails (e.g., table doesn't exist), log and continue
              console.warn(
                "Could not load conversation history:",
                error.message
              );
            }
          }
          // ALWAYS return a string when includeHistory is true (even if empty)
          return "";
        }
        // If includeHistory is false, template doesn't expect chat_history
        // But LangChain still needs a value, so return empty string (won't be used)
        return "";
      },
    },
    // Check analysis results and context relevance
    // NOTE: This step receives the MERGED results from parallel execution
    // So input.analysis, input.relevanceCheck, and input.context are now available
    async (input) => {
      console.log(
        "🔍 Checking analysis results. Available keys:",
        Object.keys(input)
      );

      // Safety check: ensure analysis exists
      const analysis = input.analysis || {
        withinPurpose: true,
        intent: "other",
        keywords: [],
        needsClarification: false,
      };

      console.log(
        "🔍 Analysis result:",
        analysis ? "✅ Present" : "❌ Missing"
      );

      // First check: Greeting detection (from analysis chain)
      if (analysis.intent === "greeting") {
        const personality = getPersonality();
        return {
          answer: `Hello! 👋 I'm ${personality.name}, ${personality.position} working for ${personality.company}.\n\nI'm here to help you with ${personality.company}! I can assist you with:\n\n- 📦 **Installation & Setup** - Getting started with the platform\n- ⚙️ **Configuration** - Setting up and customizing your environment\n- 📚 **Usage Guides** - How to use features and tools\n- 🔌 **API Integration** - API endpoints and integration\n- 🐛 **Troubleshooting** - Solving issues and debugging\n- ✨ **Features & Capabilities** - What ${personality.company} can do\n\nWhat would you like to know about ${personality.company}?`,
          sources: [],
          confidence: "high",
          greeting: true,
          intent: analysis.intent,
        };
      }

      // Second check: Purpose check (from analysis chain)
      if (!analysis.withinPurpose) {
        const personality = getPersonality();
        return {
          answer: `I'm sorry, but I'm not able to help with that topic. As ${personality.name}, I specialize in assisting with ${personality.company}.\n\nI can help you with:\n- Installation and setup\n- Configuration\n- Usage guides\n- API information\n- Troubleshooting\n\nPlease feel free to ask me anything about ${personality.company}!`,
          sources: [],
          confidence: "low",
          outOfContext: true,
          purposeMismatch: true,
        };
      }

      // Third check: Clarity check (from analysis chain)
      if (analysis.needsClarification) {
        return {
          answer: `${
            analysis.suggestedClarification ||
            "Could you provide more details about what specifically you need help with?"
          }\n\nDetected intent: ${analysis.intent}\nKeywords: ${
            analysis.keywords ? analysis.keywords.join(", ") : "none"
          }`,
          sources: [],
          confidence: "low",
          needsClarification: true,
          intent: analysis.intent,
          keywords: analysis.keywords || [],
        };
      }

      // Fourth check: Similarity-based relevance check
      if (!input.relevanceCheck || !input.relevanceCheck.isRelevant) {
        const personality = getPersonality();
        return {
          answer: `I apologize, but I don't have information about that specific topic in my knowledge base.\n\nI can help you with ${personality.company} topics such as:\n- Installation and getting started\n- Configuration and setup\n- Usage and features\n- API integration\n- Troubleshooting common issues\n\nCould you try rephrasing your question or asking about something related to ${personality.company}?`,
          sources: [],
          confidence: "low",
          outOfContext: true,
          intent: analysis.intent,
          keywords: analysis.keywords || [],
        };
      }

      // Fourth check: If purpose check failed, don't use context (already handled above)
      // But also ensure we filter context if analysis says to skip
      let filteredContext = input.context || "";
      if (analysis.withinPurpose === false) {
        console.log("🔍 Filtering context: Purpose check failed");
        filteredContext = ""; // Don't use context if outside purpose
      }

      // All checks passed, proceed with normal LLM processing
      // Include analysis results for better context
      // Ensure all required prompt variables are present

      // Build the prompt input with all required variables
      // IMPORTANT: When includeHistory is true, chat_history MUST be in this object
      // CRITICAL: Ensure context always exists (even if empty string)
      const promptInput = {
        context:
          filteredContext !== undefined && filteredContext !== null
            ? String(filteredContext)
            : "",
        question: input.question || "",
      };

      console.log(
        "🔍 Prompt input prepared. Context length:",
        promptInput.context?.length || 0
      );

      // CRITICAL: If includeHistory is true, the template HAS {chat_history} placeholder
      // LangChain REQUIRES all template variables to be provided
      // We MUST include it even if empty - otherwise LangChain throws an error
      if (includeHistory) {
        // Try to get from step 1, but always ensure it's a string
        const historyFromStep1 = input.chat_history;
        if (historyFromStep1 !== undefined && historyFromStep1 !== null) {
          promptInput.chat_history = String(historyFromStep1);
        } else {
          // Fallback: compute it now (should never happen, but safety net)
          promptInput.chat_history = await getChatHistory();
        }
      }

      return promptInput;
    },
    // Final safety check: detect early returns and ensure prompt variables exist
    async (input) => {
      // Check if this is an early return (out-of-context, needs clarification, etc.)
      // These should bypass the prompt entirely
      if (
        input.outOfContext ||
        input.needsClarification ||
        input.purposeMismatch ||
        (input.answer && !input.context)
      ) {
        // This is a final response, return it as-is (will skip prompt)
        return input;
      }

      // This is a normal flow - ensure all prompt variables exist
      // First, ensure context exists
      if (input.context === undefined || input.context === null) {
        console.warn("WARNING: context was missing, using empty string");
        input.context = "";
      }

      // Ensure question exists
      if (input.question === undefined || input.question === null) {
        console.warn("WARNING: question was missing");
        input.question = "";
      }

      // Double-check: if template expects chat_history, make sure it's there
      if (includeHistory) {
        // Ensure it exists and is a string
        if (
          !input.hasOwnProperty("chat_history") ||
          input.chat_history === undefined ||
          input.chat_history === null
        ) {
          console.warn("FALLBACK: chat_history was missing, computing now");
          input.chat_history = await getChatHistory();
        } else {
          // Ensure it's a string
          input.chat_history = String(input.chat_history);
        }
      }

      return input;
    },
    // Conditional step: route early returns or prepare for prompt
    new RunnableLambda({
      func: async (input) => {
        // Check if this is already a final response (early return from checks)
        const isEarlyReturn =
          input.greeting ||
          input.outOfContext ||
          input.needsClarification ||
          input.purposeMismatch ||
          (input.answer && typeof input.answer === "string" && !input.context);

        if (isEarlyReturn) {
          // Mark as early return and format as final response
          // Return as object (not JSON string) so it can be identified later
          return {
            _earlyReturn: true,
            answer: input.answer || "",
            sources: input.sources || [],
            confidence: input.confidence || "low",
          };
        }

        // Normal flow: ensure all prompt variables exist before passing to prompt
        // The prompt requires: context, question, and optionally chat_history
        if (!input.hasOwnProperty("context") || input.context === undefined) {
          console.warn("WARNING: context is missing, using empty string");
          input.context = "";
        }
        if (!input.hasOwnProperty("question") || input.question === undefined) {
          console.warn("WARNING: question is missing");
          input.question = "";
        }

        // Ensure context and question are strings
        input.context = String(input.context || "");
        input.question = String(input.question || "");

        // Pass to prompt (it expects an object with context, question, chat_history)
        return input;
      },
    }),
    // Conditional routing: skip prompt/llm for early returns, otherwise use prompt
    new RunnableLambda({
      func: async (input) => {
        // If this is an early return, format and return directly
        if (input._earlyReturn) {
          return JSON.stringify({
            answer: input.answer,
            sources: input.sources,
            confidence: input.confidence,
          });
        }
        // Normal flow: format prompt value using the prompt template
        // This will be passed to LLM
        return await prompt.formatPromptValue(input);
      },
    }),
    // LLM or early return handler
    new RunnableLambda({
      func: async (input) => {
        // If input is a JSON string (from early return), bypass LLM
        if (typeof input === "string") {
          try {
            const parsed = JSON.parse(input);
            // Check if it's our early return format
            if (parsed.answer !== undefined) {
              // Return as string so StringOutputParser will pass it through
              return input; // Return the JSON string as-is
            }
          } catch (e) {
            // If parsing fails, it's not a JSON string, continue to LLM
          }
        }
        // Normal flow: pass prompt value to LLM
        const llmResponse = await llm.invoke(input);
        return llmResponse;
      },
    }),
    new StringOutputParser(),
    // Parse JSON response
    (text) => {
      // text could be:
      // 1. JSON string from early return: parse it
      // 2. LLM response text: parse JSON from it
      if (typeof text === "string") {
        // Try to parse as JSON
        try {
          const parsed = JSON.parse(text);
          if (parsed.answer !== undefined) {
            return parsed; // Early return JSON
          }
        } catch (e) {
          // Not valid JSON, treat as LLM response text
        }
      }
      // If already a structured response (out-of-context), return it
      if (typeof text === "object" && text.outOfContext) {
        return text;
      }
      // Parse LLM response text as JSON
      return parseJSONResponse(text);
    },
  ]);

  // Store memory reference in chain for updating
  chain.memory = memory;

  return chain;
}
