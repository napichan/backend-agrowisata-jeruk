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
  findAdminProfileById,
  findUserAccountByEmail,
} from "../models/user.model.js";

// Login admin dan buat Bearer Token
export async function loginAdmin(req: Request, res: Response) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!email || !password) {
    return res.status(400).json({
      message: "Email dan password wajib diisi.",
    });
  }

  try {
    const admin = await findUserAccountByEmail(email);

    if (!admin || !(await bcrypt.compare(password, admin.password))) {
      return res.status(401).json({
        message: "Email atau password salah.",
      });
    }

    if (admin.role !== "admin" || admin.status !== "active") {
      return res.status(403).json({
        message: "Akun tidak memiliki akses admin aktif.",
      });
    }

    const jti = randomUUID();

    const token = jwt.sign({ jti }, JWT_SECRET, {
      algorithm: "HS256",
      subject: String(admin.id),
      expiresIn: TOKEN_TTL_SECONDS,
    });

    const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);

    await createSession("admin_sessions", admin.id, hashToken(token), expiresAt);

    return res.json({
      message: "Login berhasil.",
      token_type: "Bearer",
      access_token: token,
      expires_in: TOKEN_TTL_SECONDS,
      user: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (error) {
    console.error("Login admin gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}

// Periksa token yang sedang digunakan + ambil profil admin
export async function getAdminProfile(_req: Request, res: Response) {
  try {
    const admin = await findAdminProfileById(res.locals.adminId as number);

    if (!admin) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    return res.json({
      message: "Token valid.",
      authenticated: true,
      user: admin,
    });
  } catch (error) {
    console.error("Gagal mengambil profil admin:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}

// Logout dan cabut token dari database
export async function logoutAdmin(_req: Request, res: Response) {
  try {
    const revoked = await revokeSession(
      "admin_sessions",
      hashToken(res.locals.token as string),
    );

    if (!revoked) {
      return res.status(401).json({
        message: "Sesi sudah tidak berlaku.",
      });
    }

    return res.json({
      message: "Logout berhasil. Token sudah dicabut.",
    });
  } catch (error) {
    console.error("Logout admin gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}
