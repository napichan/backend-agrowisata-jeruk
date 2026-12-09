import { Router } from "express";

import {
  getAdminProfile,
  loginAdmin,
  logoutAdmin,
} from "../controllers/auth.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";
import { authLimiter } from "../middlewares/rate-limit.middleware.js";

const router = Router();

// Login admin dan buat Bearer Token (dibatasi untuk mencegah brute force)
router.post("/login", authLimiter, loginAdmin);

// Periksa token yang sedang digunakan + ambil profil admin
router.get("/me", authenticateToken, getAdminProfile);

// Logout dan cabut token dari database
router.post("/logout", authenticateToken, logoutAdmin);

export default router;
