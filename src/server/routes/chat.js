import express from "express";
import { chatController } from "../controllers/chat.controller.js";

const router = express.Router();

// POST /api/chat - Send a question to the AI
router.post("/", chatController.handleChat);

// GET /api/chat/history/:sessionId - Get conversation history
router.get("/history/:sessionId", chatController.getHistory);

export default router;
