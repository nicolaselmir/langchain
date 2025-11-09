import express from "express";
import cors from "cors";
import chatRoutes from "./routes/chat.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

// Middleware - must be before routes
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "deeepSpace AI Chat API" });
});

// API Routes
app.use("/api/chat", chatRoutes);

// Error handling middleware (must be last)
app.use(errorHandler);

export default app;
