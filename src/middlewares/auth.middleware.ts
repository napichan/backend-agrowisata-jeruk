import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

import { JWT_SECRET, hashToken } from "../config/auth.config.js";
import { isSessionActive, type SessionTable } from "../models/session.model.js";
import { findUserAccessStatus } from "../models/user.model.js";

type AuthMiddlewareConfig = {
  role: "admin" | "user";
  sessionTable: SessionTable;
  localsIdKey: "adminId" | "userId";
  messages: {
    missingToken: string;
    invalidToken: string;
    expiredSession: string;
    inactiveAccount: string;
    jwtError: string;
    serverError: string;
    logLabel: string;
  };
};

function createAuthMiddleware(config: AuthMiddlewareConfig) {
  return async function authenticate(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const authorization = req.headers.authorization;
    const [scheme, token] = authorization?.split(" ") ?? [];

    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ message: config.messages.missingToken });
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET, {
        algorithms: ["HS256"],
      }) as jwt.JwtPayload;

      if (typeof payload.sub !== "string" || typeof payload.jti !== "string") {
        return res.status(401).json({ message: config.messages.invalidToken });
      }

      const accountId = Number(payload.sub);

      if (!Number.isSafeInteger(accountId) || accountId <= 0) {
        return res.status(401).json({ message: config.messages.invalidToken });
      }

      const sessionActive = await isSessionActive(
        config.sessionTable,
        accountId,
        hashToken(token),
      );

      if (!sessionActive) {
        return res
          .status(401)
          .json({ message: config.messages.expiredSession });
      }

      const account = await findUserAccessStatus(accountId);

      if (
        !account ||
        account.role !== config.role ||
        account.status !== "active"
      ) {
        return res
          .status(403)
          .json({ message: config.messages.inactiveAccount });
      }

      res.locals[config.localsIdKey] = accountId;
      res.locals.token = token;

      return next();
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        return res.status(401).json({ message: config.messages.jwtError });
      }

      console.error(config.messages.logLabel, error);

      return res.status(500).json({ message: config.messages.serverError });
    }
  };
}

// Autentikasi khusus admin (web dashboard)
export const authenticateToken = createAuthMiddleware({
  role: "admin",
  sessionTable: "admin_sessions",
  localsIdKey: "adminId",
  messages: {
    missingToken: "Token autentikasi tidak ditemukan.",
    invalidToken: "Token autentikasi tidak valid.",
    expiredSession: "Sesi login tidak ditemukan atau sudah kedaluwarsa.",
    inactiveAccount: "Akses ditolak. Akun admin tidak aktif atau tidak valid.",
    jwtError: "Token autentikasi tidak valid atau sudah kedaluwarsa.",
    serverError: "Terjadi kesalahan pada proses autentikasi.",
    logLabel: "Gagal memvalidasi autentikasi admin:",
  },
});

// Autentikasi khusus pengguna (aplikasi mobile/Flutter)
export const authenticateUserToken = createAuthMiddleware({
  role: "user",
  sessionTable: "user_sessions",
  localsIdKey: "userId",
  messages: {
    missingToken: "Token pengguna tidak ditemukan.",
    invalidToken: "Token pengguna tidak valid.",
    expiredSession: "Sesi pengguna tidak ditemukan atau sudah kedaluwarsa.",
    inactiveAccount:
      "Akses ditolak. Akun pengguna tidak aktif atau tidak valid.",
    jwtError: "Token pengguna tidak valid atau sudah kedaluwarsa.",
    serverError: "Terjadi kesalahan pada proses autentikasi pengguna.",
    logLabel: "Gagal memvalidasi autentikasi pengguna:",
  },
});
