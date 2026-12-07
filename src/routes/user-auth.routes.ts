import { Router } from "express";

import {
  getUserProfile,
  loginUser,
  logoutUser,
  registerUser,
  updateUserProfile,
} from "../controllers/user-auth.controller.js";
import { authenticateUserToken } from "../middlewares/auth.middleware.js";

const router = Router();

// POST /api/user/register
router.post("/register", registerUser);

// POST /api/user/login
router.post("/login", loginUser);

// GET /api/user/me
router.get("/me", authenticateUserToken, getUserProfile);

// PATCH /api/user/me
router.patch("/me", authenticateUserToken, updateUserProfile);

// POST /api/user/logout
router.post("/logout", authenticateUserToken, logoutUser);

export default router;
