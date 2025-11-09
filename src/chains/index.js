// Export main chain
export { createAgent } from "./main/index.js";
export {
  getPromptTemplate,
  getPersonality,
  loadPersonality,
  buildSystemPrompt,
} from "./main/prompts.js";

// Export analysis chain
export { analyzeQuestion, createAnalysisChain } from "./analysis/index.js";
export {
  getAnalysisPrompt,
  loadPersonality as loadAnalysisPersonality,
} from "./analysis/prompts.js";
