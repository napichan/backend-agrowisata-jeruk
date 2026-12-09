import { Router } from "express";

import {
  cancelMyBooking,
  createBookingForUser,
  getMyBookingDetail,
  getMyBookings,
  setMyPaymentMethod,
  uploadMyPaymentProof,
} from "../controllers/user-booking.controller.js";
import { authenticateUserToken } from "../middlewares/auth.middleware.js";
import { uploadPaymentProof } from "../middlewares/upload.middleware.js";
import { uploadLimiter } from "../middlewares/rate-limit.middleware.js";

const router = Router();

// Semua route pemesanan wajib memakai token pengguna (bukan token admin).
router.use(authenticateUserToken);

// POST /api/user/bookings
router.post("/", createBookingForUser);

// GET /api/user/bookings
router.get("/", getMyBookings);

// GET /api/user/bookings/:id
router.get("/:id", getMyBookingDetail);

// POST /api/user/bookings/:id/payment (multipart, field "proof")
router.post("/:id/payment", uploadLimiter, uploadPaymentProof, uploadMyPaymentProof);

// PATCH /api/user/bookings/:id/payment-method
router.patch("/:id/payment-method", setMyPaymentMethod);

// PATCH /api/user/bookings/:id/cancel
router.patch("/:id/cancel", cancelMyBooking);

export default router;
