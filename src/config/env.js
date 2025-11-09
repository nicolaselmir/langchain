import dotenv from "dotenv";

dotenv.config();

export const config = {
  supabase: {
    url: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  },
  mistral: {
    apiKey: process.env.MISTRAL_API_KEY,
    model: process.env.MISTRAL_MODEL || "mistral-tiny",
    temperature: parseFloat(process.env.MISTRAL_TEMPERATURE || "0.2"),
  },
  documents: {
    tableName: "documents",
    queryName: "match_documents",
    directory: "./docs",
    similarityThreshold: parseFloat(process.env.SIMILARITY_THRESHOLD || "0.5"),
    k: parseInt(process.env.RETRIEVER_K || "4"),
  },
  langsmith: {
    enabled: process.env.LANGCHAIN_TRACING_V2 === "true",
    apiKey: process.env.LANGCHAIN_API_KEY,
    project: process.env.LANGCHAIN_PROJECT || "langchain-rag-agent",
  },
};

// Configure LangSmith tracing if enabled
if (config.langsmith.enabled && config.langsmith.apiKey) {
  // LangChain automatically uses these environment variables
  // Setting them explicitly ensures they're available
  process.env.LANGCHAIN_TRACING_V2 = "true";
  process.env.LANGCHAIN_API_KEY = config.langsmith.apiKey;
  if (config.langsmith.project) {
    process.env.LANGCHAIN_PROJECT = config.langsmith.project;
  }
  console.log(
    `🔍 LangSmith tracing enabled for project: ${config.langsmith.project}`
  );
} else if (config.langsmith.enabled) {
  console.warn(
    "⚠️  LangSmith tracing is enabled but LANGCHAIN_API_KEY is not set"
  );
}
