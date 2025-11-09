import { ChatMistralAI } from "@langchain/mistralai";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { RunnableSequence } from "@langchain/core/runnables";
import { getAnalysisPrompt } from "./prompts.js";
import { config } from "../../config/env.js";

/**
 * LLM-based analysis (accurate, uses API call)
 * This is the only analysis method - strictly LLM-based
 */
async function llmBasedAnalysis(question, chatHistory = null) {
  try {
    // Use a smaller/faster model for analysis
    const llm = new ChatMistralAI({
      model: config.mistral.model || "mistral-tiny",
      temperature: 0.1, // Lower temperature for consistent analysis
    });

    // Always pass chatHistory (even if null/empty) - template will handle it
    const prompt = getAnalysisPrompt(chatHistory);
    const parser = new StringOutputParser();

    const chain = RunnableSequence.from([prompt, llm, parser]);

    // Always provide chat_history, even if empty string
    // This ensures template variables match
    const promptInput = {
      question,
      chat_history: chatHistory || "", // Always provide chat_history, even if empty
    };

    const response = await chain.invoke(promptInput);

    // Parse JSON response
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (parseError) {
      console.warn(
        "Failed to parse LLM analysis response:",
        parseError.message
      );
      throw new Error("Failed to parse LLM analysis response");
    }

    // If no JSON found in response, throw error
    throw new Error("No valid JSON found in LLM response");
  } catch (error) {
    console.error("LLM analysis failed:", error.message);
    throw error;
  }
}

/**
 * Main analysis function
 * Always uses LLM-based analysis
 */
export async function analyzeQuestion(question, chatHistory = null) {
  // Input validation
  if (
    !question ||
    typeof question !== "string" ||
    question.trim().length === 0
  ) {
    console.warn("analyzeQuestion: Invalid question input:", question);
    return {
      withinPurpose: false,
      reason: "Empty or invalid question",
      intent: "other",
      keywords: [],
      clarity: "low",
      needsClarification: true,
      suggestedClarification: "Please provide a question",
    };
  }

  try {
    // Always use LLM-based analysis
    const result = await llmBasedAnalysis(question, chatHistory);

    // Validate result
    if (!result || typeof result !== "object") {
      console.error(
        "analyzeQuestion: Invalid result type:",
        typeof result,
        result
      );
      throw new Error(`Analysis returned invalid result: ${typeof result}`);
    }

    // Ensure required fields exist
    if (result.withinPurpose === undefined) {
      console.warn(
        "analyzeQuestion: Missing withinPurpose, defaulting to true"
      );
      result.withinPurpose = true;
    }

    return result;
  } catch (error) {
    console.error(
      "analyzeQuestion: Error during analysis:",
      error.message,
      error.stack
    );
    // Return safe default on error
    return {
      withinPurpose: true,
      reason: "Analysis error, proceeding with caution",
      intent: "other",
      keywords: [],
      clarity: "medium",
      needsClarification: false,
    };
  }
}

/**
 * Create an analysis chain (LangChain Runnable)
 * Always uses LLM-based analysis
 */
export async function createAnalysisChain() {
  const prompt = getAnalysisPrompt();
  const llm = new ChatMistralAI({
    model: config.mistral.model || "mistral-tiny",
    temperature: 0.1,
  });

  const parser = new StringOutputParser();

  const parseJSONResponse = (text) => {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      throw new Error("No valid JSON found in response");
    } catch (error) {
      console.error("Failed to parse analysis JSON:", error.message);
      throw error;
    }
  };

  return RunnableSequence.from([prompt, llm, parser, parseJSONResponse]);
}
