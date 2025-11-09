import fs from "fs";
import path from "path";
import { createTextSplitter } from "./splitters.js";
import { config } from "../config/env.js";

export async function loadAndSplitDocs() {
  // Read all .md and .mdx files from the docs directory
  const docsDir = config.documents.directory;
  const files = fs
    .readdirSync(docsDir)
    .filter((file) => file.endsWith(".md") || file.endsWith(".mdx"));

  // Load all markdown files (both .md and .mdx)
  const docs = files.map((file) => {
    const filePath = path.join(docsDir, file);
    const content = fs.readFileSync(filePath, "utf-8");
    return {
      pageContent: content,
      metadata: { source: filePath },
    };
  });

  const textSplitter = createTextSplitter();
  return textSplitter.splitDocuments(docs);
}
