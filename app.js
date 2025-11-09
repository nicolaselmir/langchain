// Import config first to initialize LangSmith if enabled
import "./src/config/env.js";

import { loadAndSplitDocs } from "./src/document/loaders.js";
import {
  storeEmbeddings,
  initializeVectorStore,
} from "./src/vectorstore/supabase.js";
import { createAgent } from "./src/chains/index.js";
import { startAgent } from "./src/cli/interface.js";
import { ConversationMemory, createSessionId } from "./src/memory/manager.js";

async function main() {
  try {
    // Check if we need to update embeddings
    const forceUpdate = process.env.FORCE_UPDATE === "true";
    const { supabaseClient, embeddings, needsUpdate } =
      await initializeVectorStore(forceUpdate);

    if (needsUpdate) {
      // Load and split documents
      console.log("Loading documents...");
      const splitDocs = await loadAndSplitDocs();
      console.log(`Loaded and split ${splitDocs.length} document chunks.`);

      // Store embeddings in Supabase (only if needed)
      await storeEmbeddings(splitDocs, forceUpdate);
    } else {
      console.log("Using existing vector store. No updates needed.");
    }

    // Create conversation session and memory
    const sessionId = createSessionId();
    console.log(`Starting conversation session: ${sessionId}`);
    const memory = new ConversationMemory(sessionId);

    // Create the retrieval chain with memory
    console.log("Creating agent with conversation memory...");
    const retrievalChain = await createAgent(
      supabaseClient,
      embeddings,
      memory
    );

    // Start the interactive CLI with memory
    await startAgent(retrievalChain, memory);
  } catch (error) {
    console.error("Fatal error:", error);
    process.exit(1);
  }
}

main();
