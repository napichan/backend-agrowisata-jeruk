import type { RowDataPacket, ResultSetHeader } from "mysql2";

import { db } from "../config/database.js";

export type SessionTable = "admin_sessions" | "user_sessions";

type SessionRow = RowDataPacket & {
  id: number;
};

// Menyimpan sesi login (admin maupun pengguna) ke database.
export async function createSession(
  table: SessionTable,
  userId: number,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.execute(
    `INSERT INTO ${table} (user_id, token_hash, expires_at)
     VALUES (?, ?, ?)`,
    [userId, tokenHash, expiresAt],
  );
}

// Memeriksa apakah sesi dengan token tersebut masih aktif.
export async function isSessionActive(
  table: SessionTable,
  userId: number,
  tokenHash: string,
): Promise<boolean> {
  const [sessions] = await db.execute<SessionRow[]>(
    `SELECT id
     FROM ${table}
     WHERE user_id = ?
       AND token_hash = ?
       AND expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [userId, tokenHash],
  );

  return sessions.length > 0;
}

// Mencabut sesi berdasarkan token (logout).
export async function revokeSession(
  table: SessionTable,
  tokenHash: string,
): Promise<boolean> {
  const [result] = await db.execute<ResultSetHeader>(
    `DELETE FROM ${table}
     WHERE token_hash = ?`,
    [tokenHash],
  );

  return result.affectedRows > 0;
}
