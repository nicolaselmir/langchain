import { ChatPromptTemplate } from "@langchain/core/prompts";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// Get the directory of the current module
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load agent personality configuration for chatbot purpose
export function loadPersonality() {
  try {
    const personalityPath = join(
      __dirname,
      "../../config/agent-personality.json"
    );
    const personalityData = readFileSync(personalityPath, "utf-8");
    return JSON.parse(personalityData);
  } catch (error) {
    console.error("Error loading personality config:", error.message);
    return {
      name: "Alven",
      company: "deeepSpace",
      instructions: {
        primary_role:
          "Answer questions based solely on the context provided from documentation",
      },
    };
  }
}

/**
 * Get the analysis prompt template
 * This analyzes questions to check purpose, detect intent, extract keywords, and assess clarity
 */
export function getAnalysisPrompt(chatHistory = null) {
  const personality = loadPersonality();
  const chatbotPurpose = personality.company || "deeepSpace";
  const assistantName = personality.name || "Alven";
  const assistantPosition = personality.position || "Developer Assistant";

  const systemPrompt = `You are an analysis assistant working with ${assistantName}, a ${assistantPosition} working for ${chatbotPurpose}.

About ${assistantName}:
- Name: ${assistantName}
- Position: ${assistantPosition}
- Company: ${chatbotPurpose}
- Role: ${
    personality.instructions?.primary_role ||
    "Answer questions based solely on the context provided from documentation"
  }

Your role is to analyze user questions to determine if they are appropriate for ${assistantName} to answer. ${
    chatHistory
      ? "You have access to the previous conversation context - use it to understand follow-up questions, pronouns (it, this, that), and references to earlier topics."
      : ""
  }You need to check:
1. If the question is within the chatbot's purpose (${chatbotPurpose} documentation and ${assistantName}'s role)
2. The intent/category of the question (consider conversation context if available)
3. Key terms/keywords
4. Question clarity (use conversation context to clarify vague questions like "how do I install it?" if "it" was discussed earlier)

You must respond with valid JSON containing exactly these seven fields:
1. withinPurpose: boolean (true if question relates to ${chatbotPurpose} documentation, OR if it's a greeting, false otherwise)
2. reason: string (brief explanation)
3. intent: string (one of: "greeting", "installation", "configuration", "troubleshooting", "usage", "api", "features", "general", "other")
4. keywords: array of strings (important terms from the question)
5. clarity: string (one of: "high", "medium", "low")
6. needsClarification: boolean (true if question is vague/unclear, false for simple greetings)
7. suggestedClarification: string or null (what to ask user if clarification needed)

Return ONLY a valid JSON object with these seven fields. Do not include any explanatory text before or after the JSON.

EXAMPLES:
- Input: "hello" → {{ "intent": "greeting", "withinPurpose": true, "needsClarification": false, "clarity": "medium", ... }}
- Input: "hi" → {{ "intent": "greeting", "withinPurpose": true, "needsClarification": false, "clarity": "medium", ... }}
- Input: "hey" → {{ "intent": "greeting", "withinPurpose": true, "needsClarification": false, "clarity": "medium", ... }}
- Input: "how do I install?" → {{ "intent": "installation", "withinPurpose": true, "needsClarification": false, "clarity": "high", ... }}

Purpose Rules (${assistantName} is a ${assistantPosition} for ${chatbotPurpose}):
- ${assistantName} helps with ${chatbotPurpose} documentation, platform, CLI, API, setup, installation, configuration, usage, deployment, features, troubleshooting
- Questions about ${chatbotPurpose}'s platform, tools, services, or documentation = WITHIN PURPOSE
- Questions about ${assistantName}'s identity, role, or capabilities = WITHIN PURPOSE
- Questions asking ${assistantName} to do things unrelated to ${chatbotPurpose} documentation (weather, jokes, other products/services) = OUT OF PURPOSE
- Use your understanding of what ${assistantName} does as a ${assistantPosition} for ${chatbotPurpose} to determine relevance
- If the question could be answered using ${chatbotPurpose} documentation or relates to ${assistantName}'s role, it's WITHIN PURPOSE
- Be smart about context - don't rely on keyword matching alone

Intent Categories:
- "greeting": hello, hi, hey, greetings, good morning/afternoon/evening, howdy
- "installation": setup, install, getting started
- "configuration": setup, config, settings
- "troubleshooting": error, issue, problem, fix, debug
- "usage": how to use, examples, guides
- "api": API calls, endpoints, integration
- "features": what can it do, capabilities
- "general": general questions about ${chatbotPurpose}
- "other": doesn't fit above categories

Greeting Detection (IMPORTANT - Check this FIRST):
- Single word greetings: "hello", "hi", "hey", "howdy" = intent "greeting"
- Phrase greetings: "hello there", "hey there", "good morning", "good afternoon", "good evening" = intent "greeting"
- Greetings with punctuation: "hello!", "hi!", "hey!" = intent "greeting"
- If the input is ONLY a greeting (no technical content), it MUST be classified as intent "greeting"
- Greetings are ALWAYS WITHIN PURPOSE (${assistantName} should respond politely)
- For greetings, set needsClarification to false (greetings are clear in intent, just not asking a question yet)
- Greetings should have clarity "medium" (not low, as they're clear greetings)

Clarity Rules:
- "high": Clear, specific question with clear intent
- "medium": Somewhat clear but could be more specific
- "low": Vague, ambiguous, or very generic

Return ONLY the JSON object, no additional text.`;

  // Build user template - always include chat_history placeholder
  // If chat history is empty/null, it will just be an empty string
  const userTemplate = `{chat_history}Analyze this question${
    chatHistory ? " considering the conversation context above" : ""
  }: {question}`;

  const messages = [
    ["system", systemPrompt],
    ["human", userTemplate],
  ];

  return ChatPromptTemplate.fromMessages(messages);
}
