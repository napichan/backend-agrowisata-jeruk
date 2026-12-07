import { Router } from "express";

import {
  getDashboard,
  getLoginActivityList,
} from "../controllers/dashboard.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Statistik dashboard admin
router.get("/dashboard", authenticateToken, getDashboard);

// Riwayat aktivitas login admin
router.get("/login-activity", authenticateToken, getLoginActivityList);

export default router;
