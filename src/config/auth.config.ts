import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";

export const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

if (JWT_SECRET.length < 32) {
  throw new Error(
    "JWT_SECRET wajib diisi dengan secret minimal 32 karakter.",
  );
}

export const TOKEN_TTL_SECONDS = 2 * 60 * 60;
export const REMEMBER_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(
  userId: number,
  ttlSeconds: number = TOKEN_TTL_SECONDS,
): string {
  return jwt.sign({ jti: randomUUID() }, JWT_SECRET, {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: ttlSeconds,
  });
}
