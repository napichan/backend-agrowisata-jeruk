import { Router } from "express";

import { getPackages } from "../controllers/package.controller.js";

const router = Router();

// Katalog paket publik
router.get("/packages", getPackages);

export default router;
