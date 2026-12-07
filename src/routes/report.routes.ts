import { Router } from "express";

import { getReportHandler } from "../controllers/report.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Laporan booking & pembayaran
router.get("/", authenticateToken, getReportHandler);

export default router;
