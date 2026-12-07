import { Router } from "express";

import {
  getChatbotWelcome,
  sendChatbotMessage,
} from "../controllers/chatbot.controller.js";

const router = Router();

// GET /api/chatbot/welcome
router.get("/welcome", getChatbotWelcome);

// POST /api/chatbot/messages
router.post("/messages", sendChatbotMessage);

export default router;
