import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export const createTextSplitter = (options = {}) => {
  // Optimized for documentation: larger chunks preserve more context
  const { chunkSize = 1800, chunkOverlap = 300 } = options;
  return new RecursiveCharacterTextSplitter({
    chunkSize,
    chunkOverlap,
  });
};
