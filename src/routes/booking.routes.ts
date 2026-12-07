import { Router } from "express";

import {
  getBookingDetail,
  getBookings,
  getBookingStatsHandler,
  updateBookingStatusHandler,
} from "../controllers/booking.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Statistik pemesanan (harus di atas route /:id)
router.get("/stats", authenticateToken, getBookingStatsHandler);

// Daftar pemesanan
router.get("/", authenticateToken, getBookings);

// Detail pemesanan
router.get("/:id", authenticateToken, getBookingDetail);

// Ubah status pemesanan
router.patch("/:id/status", authenticateToken, updateBookingStatusHandler);

export default router;
