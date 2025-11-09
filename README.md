# ACME Company Knowledge AI Agent (LangChain JS + Mistral)

This project demonstrates a Retrieval-Augmented Generation (RAG) agent using [LangChain](https://js.langchain.com/) and [Mistral AI](https://docs.mistral.ai/) to answer questions about ACME Corp based on internal company context.

## Setup

1. **Clone/download this repo.**
2. **Install dependencies:**
   ```
   npm install
   # or
   yarn install
   ```
3. **Create a `.env` file** in the root with your Mistral API key:
   ```
   MISTRAL_API_KEY=your-mistral-api-key-here
   ```

## How it works

- Company docs live in `data/company_docs.json` (edit/add your real docs here).
- On each run, docs are split & loaded, a vector store is built in memory, and user questions are answered by searching context + invoking Mistral AI.

## Run the agent

```bash
node app.js
```

You’ll see answers to some demo questions about ACME Corp pulled from the local dummy docs.

## Customizing

- **Add more company docs:** Just edit `data/company_docs.json`.
- **Live/app integration:** Use `askCompanyAgent(question, vectorStore)` from `app.js` in your app/server/bot code.

---

Built with best practices: modular structure, clear separation of data, utils, and app logic. Replace dummy data with your real company knowledge for an instant RAG agent.
