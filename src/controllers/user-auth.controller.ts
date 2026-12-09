import { createHmac, randomBytes, randomInt } from "node:crypto";
import type { Request, Response } from "express";
import bcrypt from "bcryptjs";

import {
  JWT_SECRET,
  TOKEN_TTL_SECONDS,
  hashToken,
  signAccessToken,
} from "../config/auth.config.js";
import {
  findPasswordResetOtpByEmail,
  upsertPasswordResetOtp,
  verifyAndResetPasswordFromOtp,
} from "../models/password-reset-otp.model.js";
import {
  findRegistrationOtpByEmail,
  updateRegistrationOtpCode,
  upsertRegistrationOtp,
  verifyAndCreateUserFromOtp,
} from "../models/registration-otp.model.js";
import { safeCreateUserNotification } from "../models/notification.model.js";
import { createSession, revokeSession } from "../models/session.model.js";
import {
  findUserAccountByEmail,
  findUserProfileById,
  getUserProfileStats,
  updateUserProfile as updateUserProfileRow,
} from "../models/user.model.js";
import {
  GoogleAuthError,
  GoogleAuthNotConfiguredError,
  verifyGoogleLoginToken,
} from "../services/google-auth.service.js";
import {
  ResendNotConfiguredError,
  ResendRequestError,
  sendPasswordResetOtpEmail,
  sendRegistrationOtpEmail,
} from "../services/resend.service.js";

const OTP_TTL_SECONDS = 5 * 60; // 5 menit
const OTP_RESEND_COOLDOWN_SECONDS = 60; // 60 detik
const OTP_MAX_ATTEMPTS = 5;

function generateOtpCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

function hashOtpCode(email: string, otp: string): string {
  return createHmac("sha256", JWT_SECRET)
    .update(`register-otp:${email}:${otp}`)
    .digest("hex");
}

function hashForgotPasswordOtpCode(email: string, otp: string): string {
  return createHmac("sha256", JWT_SECRET)
    .update(`forgot-password-otp:${email}:${otp}`)
    .digest("hex");
}

// ==========================================
// REGISTER PENGGUNA (WAJIB OTP EMAIL)
// POST /api/user/register
// ==========================================

export async function registerUser(_req: Request, res: Response) {
  return res.status(400).json({
    message:
      "Pendaftaran akun wajib melalui verifikasi OTP email. Gunakan /api/user/register/request-otp.",
  });
}

// ==========================================
// MINTA OTP PENDAFTARAN
// POST /api/user/register/request-otp
// ==========================================

export async function requestRegisterOtp(req: Request, res: Response) {
  const name = String(req.body?.name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const phone = String(req.body?.phone ?? "").trim();
  const password = String(req.body?.password ?? "");

  if (!name || !email || !password) {
    return res.status(400).json({
      message: "Nama, email, dan password wajib diisi.",
    });
  }

  if (name.length < 3 || name.length > 100) {
    return res.status(400).json({
      message: "Nama lengkap minimal 3 karakter dan maksimal 100 karakter.",
    });
  }

  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      message: "Format email tidak valid.",
    });
  }

  // Nomor HP opsional, tetapi kalau diisi harus berupa nomor yang wajar.
  if (phone && !/^\+?[0-9\s-]{8,20}$/.test(phone)) {
    return res.status(400).json({
      message: "Format nomor HP tidak valid.",
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      message: "Password minimal 8 karakter.",
    });
  }

  try {
    const existingUser = await findUserAccountByEmail(email);

    if (existingUser) {
      return res.status(409).json({
        message: "Email sudah terdaftar.",
      });
    }

    const existingOtp = await findRegistrationOtpByEmail(email);

    if (
      existingOtp &&
      Number(existingOtp.seconds_since_sent) < OTP_RESEND_COOLDOWN_SECONDS
    ) {
      const retryAfter = Math.max(
        1,
        OTP_RESEND_COOLDOWN_SECONDS - Number(existingOtp.seconds_since_sent),
      );

      return res.status(429).json({
        message: `Tunggu ${retryAfter} detik sebelum meminta kode OTP baru.`,
        retry_after: retryAfter,
      });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtpCode(email, otp);
    const passwordHash = await bcrypt.hash(password, 12);

    try {
      await sendRegistrationOtpEmail({
        to: email,
        name,
        otp,
        expiresInMinutes: Math.floor(OTP_TTL_SECONDS / 60),
      });
    } catch (error) {
      if (error instanceof ResendNotConfiguredError) {
        return res.status(503).json({
          message:
            "Layanan email OTP belum aktif. Hubungi admin untuk mengatur RESEND_API_KEY.",
        });
      }

      if (error instanceof ResendRequestError) {
        return res.status(error.status).json({
          message: error.message,
        });
      }

      throw error;
    }

    await upsertRegistrationOtp({
      email,
      name,
      phone: phone || null,
      passwordHash,
      otpHash,
      ttlSeconds: OTP_TTL_SECONDS,
    });

    return res.json({
      message: "Kode OTP telah dikirim ke email Anda.",
      data: {
        email,
        expires_in: OTP_TTL_SECONDS,
        resend_cooldown: OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    console.error("Gagal memproses permintaan OTP registrasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengirim kode OTP.",
    });
  }
}

// ==========================================
// KIRIM ULANG OTP PENDAFTARAN
// POST /api/user/register/resend-otp
// ==========================================

export async function resendRegisterOtp(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();

  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      message: "Format email tidak valid.",
    });
  }

  try {
    const existingUser = await findUserAccountByEmail(email);

    if (existingUser) {
      return res.status(409).json({
        message: "Email sudah terdaftar. Silakan langsung login.",
      });
    }

    const existingOtp = await findRegistrationOtpByEmail(email);

    if (!existingOtp) {
      return res.status(404).json({
        message: "Sesi pendaftaran tidak ditemukan. Silakan isi form daftar ulang.",
      });
    }

    if (Number(existingOtp.seconds_since_sent) < OTP_RESEND_COOLDOWN_SECONDS) {
      const retryAfter = Math.max(
        1,
        OTP_RESEND_COOLDOWN_SECONDS - Number(existingOtp.seconds_since_sent),
      );

      return res.status(429).json({
        message: `Tunggu ${retryAfter} detik sebelum mengirim ulang kode OTP.`,
        retry_after: retryAfter,
      });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtpCode(email, otp);

    try {
      await sendRegistrationOtpEmail({
        to: email,
        name: existingOtp.name,
        otp,
        expiresInMinutes: Math.floor(OTP_TTL_SECONDS / 60),
      });
    } catch (error) {
      if (error instanceof ResendNotConfiguredError) {
        return res.status(503).json({
          message:
            "Layanan email OTP belum aktif. Hubungi admin untuk mengatur RESEND_API_KEY.",
        });
      }

      if (error instanceof ResendRequestError) {
        return res.status(error.status).json({
          message: error.message,
        });
      }

      throw error;
    }

    await updateRegistrationOtpCode({
      email,
      otpHash,
      ttlSeconds: OTP_TTL_SECONDS,
    });

    return res.json({
      message: "Kode OTP baru telah dikirim ke email Anda.",
      data: {
        email,
        expires_in: OTP_TTL_SECONDS,
        resend_cooldown: OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    console.error("Gagal mengirim ulang OTP registrasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengirim ulang kode OTP.",
    });
  }
}

// ==========================================
// VERIFIKASI OTP & AKTIFKAN AKUN
// POST /api/user/register/verify-otp
// ==========================================

export async function verifyRegisterOtp(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const otp = String(req.body?.otp ?? "").trim();

  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      message: "Format email tidak valid.",
    });
  }

  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({
      message: "Kode OTP harus terdiri dari 6 digit angka.",
    });
  }

  try {
    const result = await verifyAndCreateUserFromOtp({
      email,
      otpHash: hashOtpCode(email, otp),
      maxAttempts: OTP_MAX_ATTEMPTS,
      buildSession: (userId) => {
        const sessionToken = signAccessToken(userId);

        return {
          token: sessionToken,
          tokenHash: hashToken(sessionToken),
          expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000),
        };
      },
    });

    if (result.type === "not_found") {
      return res.status(400).json({
        message: "Sesi verifikasi tidak ditemukan. Silakan daftar ulang.",
      });
    }

    if (result.type === "expired") {
      return res.status(400).json({
        message: "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode baru.",
      });
    }

    if (result.type === "too_many_attempts") {
      return res.status(429).json({
        message:
          "Terlalu banyak percobaan kode salah. Silakan kirim ulang kode OTP baru.",
      });
    }

    if (result.type === "invalid_otp") {
      return res.status(400).json({
        message:
          result.remainingAttempts > 0
            ? `Kode OTP salah. Sisa percobaan: ${result.remainingAttempts}.`
            : "Kode OTP salah dan batas percobaan habis. Silakan kirim ulang kode baru.",
        remaining_attempts: result.remainingAttempts,
      });
    }

    if (result.type === "email_exists") {
      return res.status(409).json({
        message: "Email sudah terdaftar. Silakan langsung login.",
      });
    }

    await safeCreateUserNotification({
      userId: result.userId,
      type: "harvest",
      title: "Selamat Datang di Agro Jeruk Selorejo!",
      description:
        "Akun Anda sudah aktif. Pesan tiket petik jeruk atau tanya asisten AI kapan saja.",
    });

    return res.status(201).json({
      message: "Verifikasi berhasil. Akun Anda telah aktif.",
      token_type: "Bearer",
      access_token: result.token,
      expires_in: TOKEN_TTL_SECONDS,
      user: result.user,
    });
  } catch (error) {
    console.error("Gagal memverifikasi OTP registrasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memverifikasi kode OTP.",
    });
  }
}

// ==========================================
// LOGIN PENGGUNA
// POST /api/user/login
// ==========================================

export async function loginUser(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!email || !password) {
    return res.status(400).json({
      message: "Email dan password wajib diisi.",
    });
  }

  try {
    const user = await findUserAccountByEmail(email);

    if (
      !user ||
      user.role !== "user" ||
      !(await bcrypt.compare(password, user.password))
    ) {
      return res.status(401).json({
        message: "Email atau password salah.",
      });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        message: "Akun pengguna tidak aktif atau diblokir.",
      });
    }

    const token = signAccessToken(user.id);
    const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);

    await createSession("user_sessions", user.id, hashToken(token), expiresAt);

    return res.json({
      message: "Login pengguna berhasil.",
      token_type: "Bearer",
      access_token: token,
      expires_in: TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login pengguna gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat login.",
    });
  }
}

// ==========================================
// LOGIN / DAFTAR DENGAN GOOGLE
// POST /api/user/google
// ==========================================

export async function loginWithGoogle(req: Request, res: Response) {
  const idToken =
    typeof req.body?.id_token === "string" ? req.body.id_token.trim() : "";
  const accessToken =
    typeof req.body?.access_token === "string"
      ? req.body.access_token.trim()
      : "";

  if (!idToken && !accessToken) {
    return res.status(400).json({
      message: "Token autentikasi Google wajib diisi.",
    });
  }

  try {
    const googleUser = await verifyGoogleLoginToken({
      idToken: idToken || undefined,
      accessToken: accessToken || undefined,
    });

    const existing = await findUserAccountByEmail(googleUser.email);

    if (existing) {
      if (existing.role !== "user") {
        return res.status(403).json({
          message: "Akun ini tidak dapat digunakan untuk login pengguna.",
        });
      }

      if (existing.status !== "active") {
        return res.status(403).json({
          message: "Akun pengguna tidak aktif atau diblokir.",
        });
      }

      const token = signAccessToken(existing.id);
      const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);

      await createSession(
        "user_sessions",
        existing.id,
        hashToken(token),
        expiresAt,
      );

      return res.json({
        message: "Login Google berhasil.",
        requires_otp: false,
        token_type: "Bearer",
        access_token: token,
        expires_in: TOKEN_TTL_SECONDS,
        is_new_user: false,
        user: {
          id: existing.id,
          name: existing.name,
          email: existing.email,
          phone: existing.phone,
          role: existing.role,
        },
      });
    }

    // Pendaftaran pertama kali via Google: kirim OTP ke email Google via Resend.
    const existingOtp = await findRegistrationOtpByEmail(googleUser.email);

    if (
      existingOtp &&
      Number(existingOtp.seconds_since_sent) < OTP_RESEND_COOLDOWN_SECONDS
    ) {
      const retryAfter = Math.max(
        1,
        OTP_RESEND_COOLDOWN_SECONDS - Number(existingOtp.seconds_since_sent),
      );

      return res.status(429).json({
        message: `Tunggu ${retryAfter} detik sebelum meminta kode OTP baru.`,
        retry_after: retryAfter,
      });
    }

    const displayName = googleUser.name.slice(0, 100);
    const otp = generateOtpCode();
    const otpHash = hashOtpCode(googleUser.email, otp);
    const unusablePassword = await bcrypt.hash(
      randomBytes(32).toString("hex"),
      10,
    );

    try {
      await sendRegistrationOtpEmail({
        to: googleUser.email,
        name: displayName,
        otp,
        expiresInMinutes: Math.floor(OTP_TTL_SECONDS / 60),
      });
    } catch (error) {
      if (error instanceof ResendNotConfiguredError) {
        return res.status(503).json({
          message:
            "Layanan email OTP belum aktif. Hubungi admin untuk mengatur RESEND_API_KEY.",
        });
      }

      if (error instanceof ResendRequestError) {
        return res.status(error.status).json({
          message: error.message,
        });
      }

      throw error;
    }

    await upsertRegistrationOtp({
      email: googleUser.email,
      name: displayName,
      phone: null,
      passwordHash: unusablePassword,
      otpHash,
      ttlSeconds: OTP_TTL_SECONDS,
    });

    return res.json({
      message: "Kode OTP telah dikirim ke email Google Anda.",
      requires_otp: true,
      data: {
        email: googleUser.email,
        expires_in: OTP_TTL_SECONDS,
        resend_cooldown: OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    if (error instanceof GoogleAuthNotConfiguredError) {
      return res.status(503).json({
        message:
          "Login Google belum aktif. Hubungi admin untuk mengatur GOOGLE_CLIENT_ID.",
      });
    }

    if (error instanceof GoogleAuthError) {
      return res.status(error.status).json({
        message: error.message,
      });
    }

    console.error("Login Google gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat masuk dengan Google.",
    });
  }
}

// ==========================================
// LUPA KATA SANDI (OTP EMAIL VIA RESEND)
// POST /api/user/forgot-password/request-otp
// ==========================================

export async function requestForgotPasswordOtp(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({
      message: "Format email tidak valid.",
    });
  }

  try {
    const user = await findUserAccountByEmail(email);

    if (!user || user.role !== "user") {
      return res.status(404).json({
        message:
          "Email belum terdaftar. Pastikan alamat email sesuai dengan akun Anda.",
      });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        message: "Akun Anda sedang dinonaktifkan. Hubungi pengelola.",
      });
    }

    const existingOtp = await findPasswordResetOtpByEmail(email);
    if (
      existingOtp &&
      Number(existingOtp.seconds_since_sent) < OTP_RESEND_COOLDOWN_SECONDS
    ) {
      const retryAfter = Math.max(
        1,
        OTP_RESEND_COOLDOWN_SECONDS - Number(existingOtp.seconds_since_sent),
      );
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        message: `Tunggu ${retryAfter} detik sebelum meminta kode OTP baru.`,
        retry_after: retryAfter,
      });
    }

    const otp = generateOtpCode();
    const otpHash = hashForgotPasswordOtpCode(email, otp);

    try {
      await sendPasswordResetOtpEmail({
        to: email,
        name: user.name,
        otp,
        expiresInMinutes: Math.floor(OTP_TTL_SECONDS / 60),
      });
    } catch (error) {
      if (error instanceof ResendNotConfiguredError) {
        return res.status(503).json({
          message:
            "Layanan email OTP belum aktif. Hubungi admin untuk mengatur RESEND_API_KEY.",
        });
      }
      if (error instanceof ResendRequestError) {
        return res.status(error.status).json({
          message: error.message,
        });
      }
      throw error;
    }

    await upsertPasswordResetOtp({
      userId: user.id,
      email,
      otpHash,
      ttlSeconds: OTP_TTL_SECONDS,
    });

    return res.json({
      message: "Kode OTP reset kata sandi telah dikirim ke email Anda.",
      data: {
        email,
        expires_in: OTP_TTL_SECONDS,
        resend_cooldown: OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    console.error("Gagal memproses permintaan OTP lupa kata sandi:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mengirim kode OTP reset kata sandi.",
    });
  }
}

// ==========================================
// VERIFIKASI OTP & RESET KATA SANDI
// POST /api/user/forgot-password/reset
// ==========================================

export async function resetForgotPassword(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const otp = String(req.body?.otp ?? "").trim();
  const newPassword = String(req.body?.new_password ?? "");

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ message: "Format email tidak valid." });
  }

  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({ message: "Kode OTP harus 6 digit angka." });
  }

  if (
    newPassword.length < 8 ||
    !/[A-Za-z]/.test(newPassword) ||
    !/[0-9]/.test(newPassword)
  ) {
    return res.status(400).json({
      message: "Kata sandi baru minimal 8 karakter dengan kombinasi huruf dan angka.",
    });
  }

  try {
    const otpHash = hashForgotPasswordOtpCode(email, otp);
    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    const result = await verifyAndResetPasswordFromOtp({
      email,
      otpHash,
      newPasswordHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
    });

    if (result.type === "not_found") {
      return res.status(400).json({
        message: "Kode OTP tidak ditemukan atau sudah kedaluwarsa. Minta kode baru.",
      });
    }

    if (result.type === "expired") {
      return res.status(400).json({
        message: "Kode OTP sudah kedaluwarsa. Silakan minta kode baru.",
      });
    }

    if (result.type === "too_many_attempts") {
      return res.status(429).json({
        message: "Terlalu banyak percobaan OTP yang salah. Silakan minta kode baru.",
      });
    }

    if (result.type === "invalid_otp") {
      return res.status(400).json({
        message: `Kode OTP salah. Sisa percobaan: ${result.remainingAttempts}.`,
      });
    }

    if (result.type === "user_inactive") {
      return res.status(403).json({
        message: "Akun Anda sedang dinonaktifkan.",
      });
    }

    await safeCreateUserNotification({
      userId: result.userId,
      type: "ticket",
      title: "Kata Sandi Diperbarui",
      description:
        "Kata sandi akun Anda berhasil direset. Jika bukan Anda yang melakukan perubahan ini, segera hubungi pengelola.",
    });

    return res.json({
      message: "Kata sandi berhasil direset. Silakan masuk dengan kata sandi baru.",
    });
  } catch (error) {
    console.error("Gagal mereset kata sandi pengguna:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mereset kata sandi.",
    });
  }
}

// ==========================================
// PROFIL PENGGUNA
// GET /api/user/me
// ==========================================

export async function getUserProfile(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const [user, stats] = await Promise.all([
      findUserProfileById(userId),
      getUserProfileStats(userId),
    ]);

    if (!user) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    return res.json({
      message: "Profil pengguna berhasil diambil.",
      authenticated: true,
      user,
      stats: {
        active_tickets: stats.activeTickets,
        total_visits: stats.totalVisits,
        total_spent: stats.totalSpent,
      },
    });
  } catch (error) {
    console.error("Gagal mengambil profil pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil profil.",
    });
  }
}

// ==========================================
// UBAH PROFIL PENGGUNA
// PATCH /api/user/me
// ==========================================

export async function updateUserProfile(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const name = String(req.body?.name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const phone = String(req.body?.phone ?? "").trim();

  if (name.length < 3 || name.length > 100) {
    return res.status(400).json({
      message: "Nama lengkap minimal 3 karakter dan maksimal 100 karakter.",
    });
  }

  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      message: "Format email tidak valid.",
    });
  }

  if (phone && !/^\+?[0-9\s-]{8,20}$/.test(phone)) {
    return res.status(400).json({
      message: "Format nomor HP tidak valid.",
    });
  }

  try {
    const currentProfile = await findUserProfileById(userId);

    if (!currentProfile) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    if (email !== currentProfile.email.toLowerCase()) {
      return res.status(400).json({
        message:
          "Alamat email tidak dapat diubah langsung karena terhubung dengan verifikasi akun.",
      });
    }

    await updateUserProfileRow(userId, {
      name,
      email: currentProfile.email,
      phone: phone || null,
    });

    const [user, stats] = await Promise.all([
      findUserProfileById(userId),
      getUserProfileStats(userId),
    ]);

    return res.json({
      message: "Profil berhasil diperbarui.",
      user,
      stats: {
        active_tickets: stats.activeTickets,
        total_visits: stats.totalVisits,
        total_spent: stats.totalSpent,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return res.status(409).json({
        message: "Email sudah dipakai akun lain.",
      });
    }

    console.error("Gagal memperbarui profil pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui profil.",
    });
  }
}

// ==========================================
// LOGOUT PENGGUNA
// POST /api/user/logout
// ==========================================

export async function logoutUser(_req: Request, res: Response) {
  try {
    const revoked = await revokeSession(
      "user_sessions",
      hashToken(res.locals.token as string),
    );

    if (!revoked) {
      return res.status(401).json({
        message: "Sesi pengguna sudah tidak berlaku.",
      });
    }

    return res.json({
      message: "Logout berhasil. Sesi pengguna sudah dicabut.",
    });
  } catch (error) {
    console.error("Logout pengguna gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat logout.",
    });
  }
}
