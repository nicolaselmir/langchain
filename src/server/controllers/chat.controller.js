import { createAgent } from "../../chains/index.js";
import {
  initializeVectorStore,
  storeEmbeddings,
} from "../../vectorstore/supabase.js";
import { loadAndSplitDocs } from "../../document/loaders.js";
import { ConversationMemory, createSessionId } from "../../memory/manager.js";

// Global agent cache - initialized once on startup
let cachedAgent = null;
let cachedSupabaseClient = null;
let cachedEmbeddings = null;

// Initialize agent on server start
async function initializeAgent() {
  if (cachedAgent) {
    return {
      agent: cachedAgent,
      supabaseClient: cachedSupabaseClient,
      embeddings: cachedEmbeddings,
    };
  }

  try {
    const forceUpdate = process.env.FORCE_UPDATE === "true";
    const { supabaseClient, embeddings, needsUpdate } =
      await initializeVectorStore(forceUpdate);

    if (needsUpdate) {
      console.log("Loading documents...");
      const splitDocs = await loadAndSplitDocs();
      console.log(`Loaded and split ${splitDocs.length} document chunks.`);
      await storeEmbeddings(splitDocs, forceUpdate);
    }

    cachedSupabaseClient = supabaseClient;
    cachedEmbeddings = embeddings;

    // Don't cache a specific agent instance (they need per-session memory)
    return { supabaseClient, embeddings };
  } catch (error) {
    console.error("Failed to initialize agent:", error);
    throw error;
  }
}

// Get or create memory for a session
const sessionMemories = new Map();

function getMemoryForSession(sessionId) {
  if (!sessionMemories.has(sessionId)) {
    sessionMemories.set(sessionId, new ConversationMemory(sessionId));
  }
  return sessionMemories.get(sessionId);
}

export const chatController = {
  /**
   * Handle chat query request
   */
  async handleChat(req, res, next) {
    try {
      // Ensure req.body exists
      if (!req.body) {
        return res.status(400).json({
          success: false,
          error:
            "Request body is required. Please send JSON with Content-Type: application/json",
        });
      }

      const question = req.body?.question;
      const providedSessionId = req.body?.sessionId;

      if (!question || typeof question !== "string" || !question.trim()) {
        return res.status(400).json({
          success: false,
          error: "Question is required and must be a non-empty string",
        });
      }

      // Initialize agent components if not already done
      const { supabaseClient, embeddings } = await initializeAgent();

      // Get or create session ID
      const sessionId = providedSessionId || createSessionId();
      const memory = getMemoryForSession(sessionId);

      // Create agent with session memory
      const agent = await createAgent(supabaseClient, embeddings, memory);

      // Get response from agent
      const response = await agent.invoke({ question });

      // Save conversation if memory is available
      if (memory) {
        const answerText =
          typeof response === "object" ? response.answer : response;
        await memory.saveExchange(question, answerText);
      }

      res.json({
        success: true,
        answer: typeof response === "object" ? response.answer : response,
        sources: response.sources || [],
        confidence: response.confidence || "medium",
        sessionId,
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get conversation history for a session
   */
  async getHistory(req, res, next) {
    try {
      const { sessionId } = req.params;

      if (!sessionId) {
        return res.status(400).json({
          success: false,
          error: "Session ID is required",
        });
      }

      const memory = getMemoryForSession(sessionId);
      const history = await memory.getRecentHistory(50);

      res.json({
        success: true,
        messages: history.map((msg) => ({
          role: msg.role,
          content: msg.content,
          timestamp: msg.created_at,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
};
