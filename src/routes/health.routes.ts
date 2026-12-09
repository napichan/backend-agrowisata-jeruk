import { Router } from "express";

import { checkDatabase, checkHealth } from "../controllers/health.controller.js";

const router = Router();

// Cek backend (root & /health untuk Railway healthcheck)
router.get("/", checkHealth);
router.get("/health", checkHealth);

// Cek koneksi MySQL
router.get("/db-test", checkDatabase);

export default router;
