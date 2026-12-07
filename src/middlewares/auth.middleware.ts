import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

import { JWT_SECRET, hashToken } from "../config/auth.config.js";
import { isSessionActive } from "../models/session.model.js";
import { findUserAccessStatus } from "../models/user.model.js";

// ==========================================
// AUTENTIKASI KHUSUS ADMIN
// ==========================================

export async function authenticateToken(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authorization = req.headers.authorization;
  const [scheme, token] = authorization?.split(" ") ?? [];

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({
      message: "Token autentikasi tidak ditemukan.",
    });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;

    if (typeof payload.sub !== "string" || typeof payload.jti !== "string") {
      return res.status(401).json({
        message: "Token autentikasi tidak valid.",
      });
    }

    const adminId = Number(payload.sub);

    if (!Number.isSafeInteger(adminId) || adminId <= 0) {
      return res.status(401).json({
        message: "Token autentikasi tidak valid.",
      });
    }

    const sessionActive = await isSessionActive(
      "admin_sessions",
      adminId,
      hashToken(token),
    );

    if (!sessionActive) {
      return res.status(401).json({
        message: "Sesi login tidak ditemukan atau sudah kedaluwarsa.",
      });
    }

    const admin = await findUserAccessStatus(adminId);

    if (!admin || admin.role !== "admin" || admin.status !== "active") {
      return res.status(403).json({
        message: "Akses ditolak. Akun admin tidak aktif atau tidak valid.",
      });
    }

    res.locals.adminId = adminId;
    res.locals.token = token;

    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({
        message: "Token autentikasi tidak valid atau sudah kedaluwarsa.",
      });
    }

    console.error("Gagal memvalidasi autentikasi admin:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada proses autentikasi.",
    });
  }
}

// ==========================================
// AUTENTIKASI KHUSUS PENGGUNA FLUTTER
// ==========================================

export async function authenticateUserToken(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authorization = req.headers.authorization;
  const [scheme, token] = authorization?.split(" ") ?? [];

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({
      message: "Token pengguna tidak ditemukan.",
    });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;

    if (typeof payload.sub !== "string" || typeof payload.jti !== "string") {
      return res.status(401).json({
        message: "Token pengguna tidak valid.",
      });
    }

    const userId = Number(payload.sub);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(401).json({
        message: "Token pengguna tidak valid.",
      });
    }

    const sessionActive = await isSessionActive(
      "user_sessions",
      userId,
      hashToken(token),
    );

    if (!sessionActive) {
      return res.status(401).json({
        message: "Sesi pengguna tidak ditemukan atau sudah kedaluwarsa.",
      });
    }

    const user = await findUserAccessStatus(userId);

    if (!user || user.role !== "user" || user.status !== "active") {
      return res.status(403).json({
        message: "Akses ditolak. Akun pengguna tidak aktif atau tidak valid.",
      });
    }

    res.locals.userId = userId;
    res.locals.token = token;

    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({
        message: "Token pengguna tidak valid atau sudah kedaluwarsa.",
      });
    }

    console.error("Gagal memvalidasi autentikasi pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada proses autentikasi pengguna.",
    });
  }
}
