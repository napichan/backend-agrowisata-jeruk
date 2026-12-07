import { Router } from "express";

import {
  cancelTicketHandler,
  getTicketScans,
  getTicketStatsHandler,
  getTickets,
  scanTicketHandler,
} from "../controllers/ticket.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Statistik tiket (harus di atas route /:id)
router.get("/stats", authenticateToken, getTicketStatsHandler);

// Riwayat scan tiket
router.get("/scans", authenticateToken, getTicketScans);

// Validasi tiket hasil scan QR
router.post("/scan", authenticateToken, scanTicketHandler);

// Daftar tiket
router.get("/", authenticateToken, getTickets);

// Batalkan tiket
router.patch("/:id/cancel", authenticateToken, cancelTicketHandler);

export default router;
