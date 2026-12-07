import { Router } from "express";

import {
  getPayments,
  rejectPaymentById,
  reopenPaymentById,
  verifyPaymentById,
} from "../controllers/payment.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Daftar pembayaran
router.get("/", authenticateToken, getPayments);

// Verifikasi pembayaran + buat tiket
router.patch("/:id/verify", authenticateToken, verifyPaymentById);

// Tolak pembayaran
router.patch("/:id/reject", authenticateToken, rejectPaymentById);

// Buka kembali pembayaran yang ditolak
router.patch("/:id/reopen", authenticateToken, reopenPaymentById);

export default router;
