
import "dotenv/config";
import { createHash } from "node:crypto";

export const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

if (JWT_SECRET.length < 32) {
  throw new Error(
    "JWT_SECRET wajib diisi dengan secret minimal 32 karakter.",
  );
}

export const TOKEN_TTL_SECONDS = 2 * 60 * 60;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
