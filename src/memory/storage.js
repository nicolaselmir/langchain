import { getSupabaseClient } from "../vectorstore/client.js";

/**
 * Save a conversation message to the database
 */
export async function saveMessage(sessionId, role, content, metadata = {}) {
  const supabaseClient = getSupabaseClient();

  const { data, error } = await supabaseClient
    .from("conversations")
    .insert({
      session_id: sessionId,
      role: role, // 'user', 'assistant', or 'system'
      content: content,
      metadata: metadata,
    })
    .select()
    .single();

  if (error) {
    // If table doesn't exist, warn but don't crash
    if (error.code === "PGRST116" || error.message.includes("could not find")) {
      console.warn(
        "⚠️  Cannot save conversation: table doesn't exist. Run SQL migration first."
      );
      console.warn(
        "   See: sql/create_conversations_table.sql or SETUP_CONVERSATIONS.md"
      );
      return null;
    }
    throw new Error(`Failed to save message: ${error.message}`);
  }

  return data;
}

/**
 * Load conversation history for a session
 */
export async function loadHistory(sessionId, limit = 20) {
  const supabaseClient = getSupabaseClient();

  const { data, error } = await supabaseClient
    .from("conversations")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // If table doesn't exist, return empty array instead of throwing
    const errorMessage = error.message?.toLowerCase() || "";
    if (
      error.code === "PGRST116" ||
      errorMessage.includes("could not find") ||
      errorMessage.includes("does not exist") ||
      errorMessage.includes("schema cache")
    ) {
      console.warn(
        "⚠️  Conversations table not found. Please run the SQL migration to create it."
      );
      console.warn(
        "   See: sql/create_conversations_table.sql or SETUP_CONVERSATIONS.md"
      );
      return [];
    }
    throw new Error(`Failed to load history: ${error.message}`);
  }

  // Return in chronological order (oldest first)
  return data ? data.reverse() : [];
}

/**
 * Get the most recent messages for a session (for context)
 */
export async function getRecentMessages(sessionId, count = 10) {
  return await loadHistory(sessionId, count);
}

/**
 * Delete all messages for a session (optional utility)
 */
export async function clearSession(sessionId) {
  const supabaseClient = getSupabaseClient();

  const { error } = await supabaseClient
    .from("conversations")
    .delete()
    .eq("session_id", sessionId);

  if (error) {
    throw new Error(`Failed to clear session: ${error.message}`);
  }

  return true;
}
