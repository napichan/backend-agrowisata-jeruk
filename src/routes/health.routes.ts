import { Router } from "express";

import { checkDatabase, checkHealth } from "../controllers/health.controller.js";

const router = Router();

// Cek backend
router.get("/", checkHealth);

// Cek koneksi MySQL
router.get("/db-test", checkDatabase);

export default router;
