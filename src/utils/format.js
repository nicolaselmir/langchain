export const formatDocs = (docs) => {
  return docs.map((doc) => doc.pageContent).join("\n\n");
};
