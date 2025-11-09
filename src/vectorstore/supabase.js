import { SupabaseVectorStore } from "@langchain/community/vectorstores/supabase";
import { MistralAIEmbeddings } from "@langchain/mistralai";
import { getSupabaseClient } from "./client.js";
import { config } from "../config/env.js";

export function getEmbeddings() {
  return new MistralAIEmbeddings({
    model: "mistral-embed",
  });
}

export function getVectorStore(embeddings, supabaseClient) {
  return new SupabaseVectorStore(embeddings, {
    client: supabaseClient,
    tableName: config.documents.tableName,
    queryName: config.documents.queryName,
  });
}

/**
 * Check if the vector store already has documents
 */
export async function hasDocuments() {
  const supabaseClient = getSupabaseClient();
  const { count, error } = await supabaseClient
    .from(config.documents.tableName)
    .select("*", { count: "exact", head: true });

  if (error) {
    // If table doesn't exist, return false
    return false;
  }

  return count > 0;
}

/**
 * Store embeddings in Supabase (only if they don't exist)
 */
export async function storeEmbeddings(splitDocs, force = false) {
  const supabaseClient = getSupabaseClient();
  const embeddings = getEmbeddings();

  // Check if documents already exist
  if (!force) {
    const exists = await hasDocuments();
    if (exists) {
      console.log(
        "Documents already exist in database. Skipping embedding storage."
      );
      console.log(
        "Use FORCE_UPDATE=true or set force=true to re-embed all documents."
      );
      return { supabaseClient, embeddings };
    }
  }

  console.log("Storing embeddings in Supabase...");
  await SupabaseVectorStore.fromDocuments(splitDocs, embeddings, {
    client: supabaseClient,
    tableName: config.documents.tableName,
    queryName: config.documents.queryName,
  });
  console.log("Embeddings stored successfully!");

  return { supabaseClient, embeddings };
}

/**
 * Initialize or get existing vector store connections
 */
export async function initializeVectorStore(forceUpdate = false) {
  const supabaseClient = getSupabaseClient();
  const embeddings = getEmbeddings();

  // Check if we need to load documents
  const needsUpdate = forceUpdate || !(await hasDocuments());

  return { supabaseClient, embeddings, needsUpdate };
}
