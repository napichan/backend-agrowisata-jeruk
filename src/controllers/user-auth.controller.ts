import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

import {
  JWT_SECRET,
  TOKEN_TTL_SECONDS,
  hashToken,
} from "../config/auth.config.js";
import { createSession, revokeSession } from "../models/session.model.js";
import {
  createUserWithSession,
  findUserAccountByEmail,
  findUserProfileById,
  getUserProfileStats,
  updateUserProfile as updateUserProfileRow,
} from "../models/user.model.js";

// Membuat token khusus pengguna
function createUserToken(userId: number) {
  const jti = randomUUID();

  return jwt.sign({ jti }, JWT_SECRET, {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

// ==========================================
// REGISTER PENGGUNA
// POST /api/user/register
// ==========================================

export async function registerUser(req: Request, res: Response) {
  const name = String(req.body?.name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const phone = String(req.body?.phone ?? "").trim();
  const password = String(req.body?.password ?? "");

  if (!name || !email || !password) {
    return res.status(400).json({
      message: "Nama, email, dan password wajib diisi.",
    });
  }

  if (name.length > 100) {
    return res.status(400).json({
      message: "Nama maksimal 100 karakter.",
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
    const hashedPassword = await bcrypt.hash(password, 12);

    const { userId, token } = await createUserWithSession({
      name,
      email,
      phone: phone || null,
      passwordHash: hashedPassword,
      buildSession: (id) => {
        const sessionToken = createUserToken(id);

        return {
          token: sessionToken,
          tokenHash: hashToken(sessionToken),
          expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000),
        };
      },
    });

    return res.status(201).json({
      message: "Registrasi berhasil.",
      token_type: "Bearer",
      access_token: token,
      expires_in: TOKEN_TTL_SECONDS,
      user: {
        id: userId,
        name,
        email,
        phone: phone || null,
        role: "user",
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
        message: "Email sudah terdaftar.",
      });
    }

    console.error("Registrasi pengguna gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat registrasi.",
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

    const token = createUserToken(user.id);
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
    await updateUserProfileRow(userId, {
      name,
      email,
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
