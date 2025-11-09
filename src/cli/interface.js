import readline from "readline";
import { getPersonality } from "../chains/index.js";
import { ConversationMemory, createSessionId } from "../memory/manager.js";

export async function startAgent(retrievalChain, memory = null) {
  const personality = getPersonality();
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  async function askQuestion() {
    rl.question("Ask a question about the documentation: ", async (input) => {
      if (input.toLowerCase() === "exit") {
        rl.close();
        return;
      }

      if (!input.trim()) {
        askQuestion();
        return;
      }

      try {
        // Get response from agent (now returns JSON)
        const response = await retrievalChain.invoke({ question: input });

        // Display formatted JSON response
        console.log("\n" + "=".repeat(50));

        // Display answer
        if (typeof response === "object" && response.answer) {
          console.log("Answer:", response.answer);
        } else {
          console.log("Answer:", response);
        }

        // Display sources
        if (typeof response === "object") {
          if (response.sources && response.sources.length > 0) {
            console.log("Sources:", response.sources.join(", "));
          } else {
            console.log("Sources: (none specified)");
          }

          // Display confidence
          if (response.confidence) {
            console.log("Confidence:", response.confidence);
          }

          // Display raw JSON if requested (for debugging)
          if (process.env.DEBUG_JSON === "true") {
            console.log("\nRaw JSON:", JSON.stringify(response, null, 2));
          }
        }

        console.log("=".repeat(50) + "\n");

        // Save conversation if memory is available (save the answer text)
        if (memory) {
          const answerText =
            typeof response === "object" ? response.answer : response;
          await memory.saveExchange(input, answerText);
        }

        askQuestion();
      } catch (error) {
        console.error("Error:", error.message);
        askQuestion();
      }
    });
  }

  // Load and display conversation history if available
  if (memory) {
    try {
      const hasHistory = await memory.hasHistory();
      if (hasHistory) {
        const recentHistory = await memory.getRecentHistory(3);
        console.log("\n--- Recent conversation history ---");
        recentHistory.forEach((msg) => {
          const roleLabel = msg.role === "user" ? "You" : personality.name;
          console.log(
            `${roleLabel}: ${msg.content.substring(0, 100)}${
              msg.content.length > 100 ? "..." : ""
            }`
          );
        });
        console.log("--- Continuing conversation ---\n");
      }
    } catch (error) {
      // Silently continue if history can't be loaded (table doesn't exist yet)
      // The app will still work, just without conversation history
    }
  }

  console.log(
    `${personality.name} is ready! Ask me anything about the documentation. Type 'exit' to quit.`
  );
  askQuestion();
}
