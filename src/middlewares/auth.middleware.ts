
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import type { RowDataPacket } from "mysql2";
import { db } from "../db.js";
import { prisma } from "../prisma.js";
import { JWT_SECRET, hashToken } from "../config/auth.config.js";

type SessionRow = RowDataPacket & {
  id: number;
};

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

    const [sessions] = await db.execute<SessionRow[]>(
      `SELECT id
       FROM admin_sessions
       WHERE user_id = ?
         AND token_hash = ?
         AND expires_at > UTC_TIMESTAMP()
       LIMIT 1`,
      [adminId, hashToken(token)],
    );

    if (sessions.length === 0) {
      return res.status(401).json({
        message: "Sesi login tidak ditemukan atau sudah kedaluwarsa.",
      });
    }

    const admin = await prisma.users.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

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
