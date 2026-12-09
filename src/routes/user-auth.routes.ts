  import { Router } from "express";

import {
  getUserProfile,
  loginUser,
  loginWithGoogle,
  logoutUser,
  registerUser,
  requestForgotPasswordOtp,
  requestRegisterOtp,
  resendRegisterOtp,
  resetForgotPassword,
  updateUserProfile,
  verifyRegisterOtp,
} from "../controllers/user-auth.controller.js";
import { authenticateUserToken } from "../middlewares/auth.middleware.js";
import { authLimiter, otpLimiter } from "../middlewares/rate-limit.middleware.js";

const router = Router();

// Registrasi pengguna berbasis OTP email (Resend)
router.post("/register/request-otp", otpLimiter, requestRegisterOtp);
router.post("/register/resend-otp", otpLimiter, resendRegisterOtp);
router.post("/register/verify-otp", authLimiter, verifyRegisterOtp);

// POST /api/user/register (dinonaktifkan langsung, diarahkan ke alur OTP)
router.post("/register", authLimiter, registerUser);

// POST /api/user/login (dibatasi untuk mencegah brute force)
router.post("/login", authLimiter, loginUser);

// POST /api/user/google (login / daftar otomatis via Google Sign-In)
router.post("/google", authLimiter, loginWithGoogle);

// Lupa kata sandi berbasis OTP email (Resend)
router.post("/forgot-password/request-otp", otpLimiter, requestForgotPasswordOtp);
router.post("/forgot-password/reset", authLimiter, resetForgotPassword);

// GET /api/user/me
router.get("/me", authenticateUserToken, getUserProfile);

// PATCH /api/user/me
router.patch("/me", authenticateUserToken, updateUserProfile);

// POST /api/user/logout
router.post("/logout", authenticateUserToken, logoutUser);

export default router;
