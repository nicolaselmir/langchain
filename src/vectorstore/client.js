import { createClient } from "@supabase/supabase-js";
import { config } from "../config/env.js";

// Create a single shared Supabase client instance
let supabaseClientInstance = null;

export const getSupabaseClient = () => {
  if (!supabaseClientInstance) {
    const { url, serviceRoleKey } = config.supabase;
    if (!url || !serviceRoleKey) {
      throw new Error(
        "Supabase URL and Service Role Key must be set in environment variables"
      );
    }
    supabaseClientInstance = createClient(url, serviceRoleKey);
  }
  return supabaseClientInstance;
};

// Legacy export for backward compatibility (if needed elsewhere)
export const createSupabaseClient = getSupabaseClient;
