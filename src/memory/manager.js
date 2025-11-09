import { saveMessage, loadHistory, getRecentMessages } from "./storage.js";
import { randomUUID } from "crypto";

/**
 * Generate a unique session ID
 */
export function createSessionId() {
  return `session_${randomUUID()}`;
}

/**
 * Format conversation history for LLM (LangChain message format)
 */
export function formatHistoryForLLM(messages) {
  return messages.map((msg) => ({
    role: msg.role === "assistant" ? "ai" : msg.role,
    content: msg.content,
  }));
}

/**
 * Format conversation history as simple array for prompt inclusion
 */
export function formatHistoryAsArray(messages) {
  return messages.map(
    (msg) =>
      `${msg.role === "assistant" ? "Assistant" : "User"}: ${msg.content}`
  );
}

/**
 * Conversation Memory Manager
 * Handles saving and loading conversation history
 */
export class ConversationMemory {
  constructor(sessionId) {
    this.sessionId = sessionId;
  }

  /**
   * Save a user message
   */
  async saveUserMessage(content, metadata = {}) {
    return await saveMessage(this.sessionId, "user", content, metadata);
  }

  /**
   * Save an assistant message
   */
  async saveAssistantMessage(content, metadata = {}) {
    return await saveMessage(this.sessionId, "assistant", content, metadata);
  }

  /**
   * Save both user and assistant messages from an exchange
   */
  async saveExchange(userMessage, assistantMessage, metadata = {}) {
    await this.saveUserMessage(userMessage, metadata);
    await this.saveAssistantMessage(assistantMessage, metadata);
    return true;
  }

  /**
   * Get recent conversation history
   */
  async getRecentHistory(limit = 10) {
    return await getRecentMessages(this.sessionId, limit);
  }

  /**
   * Get formatted history for LangChain
   */
  async getFormattedHistory(limit = 10) {
    const messages = await this.getRecentHistory(limit);
    return formatHistoryForLLM(messages);
  }

  /**
   * Get history as simple text array for prompt inclusion
   */
  async getHistoryAsText(limit = 10) {
    const messages = await this.getRecentHistory(limit);
    return formatHistoryAsArray(messages);
  }

  /**
   * Check if session has any messages
   */
  async hasHistory() {
    try {
      const messages = await this.getRecentHistory(1);
      return messages.length > 0;
    } catch (error) {
      // If table doesn't exist, return false instead of crashing
      if (
        error.message.includes("could not find") ||
        error.message.includes("PGRST116")
      ) {
        return false;
      }
      throw error;
    }
  }
}
