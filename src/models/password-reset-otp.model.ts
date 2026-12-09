import { timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";

import { db } from "../config/database.js";

export interface PasswordResetOtpRow extends RowDataPacket {
  id: number;
  user_id: number;
  email: string;
  otp_hash: string;
  attempts: number;
  expires_at: Date;
  last_sent_at: Date;
  seconds_since_sent: number;
}

let ensureTablePromise: Promise<void> | null = null;

export async function ensurePasswordResetOtpTable(): Promise<void> {
  if (!ensureTablePromise) {
    ensureTablePromise = db
      .execute(
        `CREATE TABLE IF NOT EXISTS password_reset_otps (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          email VARCHAR(255) NOT NULL UNIQUE,
          otp_hash VARCHAR(64) NOT NULL,
          attempts INT NOT NULL DEFAULT 0,
          expires_at DATETIME NOT NULL,
          last_sent_at DATETIME NOT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_password_reset_expires (expires_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      )
      .then(() => undefined)
      .catch((error) => {
        ensureTablePromise = null;
        throw error;
      });
  }
  return ensureTablePromise;
}

function hashesMatch(expectedHex: string, actualHex: string): boolean {
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  if (expected.length === 0 || expected.length !== actual.length) {
    return false;
  }
  return timingSafeEqual(expected, actual);
}

export async function findPasswordResetOtpByEmail(
  email: string,
): Promise<PasswordResetOtpRow | null> {
  await ensurePasswordResetOtpTable();

  const [rows] = await db.execute<PasswordResetOtpRow[]>(
    `SELECT id, user_id, email, otp_hash, attempts, expires_at, last_sent_at,
            TIMESTAMPDIFF(SECOND, last_sent_at, NOW()) AS seconds_since_sent
     FROM password_reset_otps
     WHERE email = ?
     LIMIT 1`,
    [email],
  );

  return rows[0] ?? null;
}

export async function upsertPasswordResetOtp(input: {
  userId: number;
  email: string;
  otpHash: string;
  ttlSeconds: number;
}): Promise<void> {
  await ensurePasswordResetOtpTable();

  await db.execute(
    `INSERT INTO password_reset_otps (user_id, email, otp_hash, attempts, expires_at, last_sent_at)
     VALUES (?, ?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND), NOW())
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       otp_hash = VALUES(otp_hash),
       attempts = 0,
       expires_at = VALUES(expires_at),
       last_sent_at = NOW()`,
    [input.userId, input.email, input.otpHash, input.ttlSeconds],
  );
}

export type VerifyPasswordResetOtpResult =
  | { type: "not_found" }
  | { type: "expired" }
  | { type: "too_many_attempts" }
  | { type: "invalid_otp"; remainingAttempts: number }
  | { type: "user_inactive" }
  | { type: "success"; userId: number };

export async function verifyAndResetPasswordFromOtp(input: {
  email: string;
  otpHash: string;
  newPasswordHash: string;
  maxAttempts: number;
}): Promise<VerifyPasswordResetOtpResult> {
  await ensurePasswordResetOtpTable();

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<PasswordResetOtpRow[]>(
      `SELECT id, user_id, email, otp_hash, attempts, expires_at, last_sent_at,
              TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds_remaining
       FROM password_reset_otps
       WHERE email = ?
       LIMIT 1
       FOR UPDATE`,
      [input.email],
    );

    const record = rows[0] as
      | (PasswordResetOtpRow & { seconds_remaining: number })
      | undefined;

    if (!record) {
      await connection.commit();
      return { type: "not_found" };
    }

    if (Number(record.seconds_remaining) <= 0) {
      await connection.execute(`DELETE FROM password_reset_otps WHERE id = ?`, [
        record.id,
      ]);
      await connection.commit();
      return { type: "expired" };
    }

    if (record.attempts >= input.maxAttempts) {
      await connection.execute(`DELETE FROM password_reset_otps WHERE id = ?`, [
        record.id,
      ]);
      await connection.commit();
      return { type: "too_many_attempts" };
    }

    if (!hashesMatch(record.otp_hash, input.otpHash)) {
      const nextAttempts = record.attempts + 1;
      if (nextAttempts >= input.maxAttempts) {
        await connection.execute(
          `DELETE FROM password_reset_otps WHERE id = ?`,
          [record.id],
        );
        await connection.commit();
        return { type: "too_many_attempts" };
      }

      await connection.execute(
        `UPDATE password_reset_otps SET attempts = ? WHERE id = ?`,
        [nextAttempts, record.id],
      );
      await connection.commit();
      return {
        type: "invalid_otp",
        remainingAttempts: input.maxAttempts - nextAttempts,
      };
    }

    const [updateResult] = await connection.execute<import("mysql2/promise").ResultSetHeader>(
      `UPDATE users
       SET password = ?
       WHERE id = ? AND role = 'user' AND status = 'active'`,
      [input.newPasswordHash, record.user_id],
    );

    if (updateResult.affectedRows === 0) {
      await connection.execute(`DELETE FROM password_reset_otps WHERE id = ?`, [
        record.id,
      ]);
      await connection.commit();
      return { type: "user_inactive" };
    }

    // Cabut semua sesi aktif agar token lama tidak bisa dipakai lagi setelah reset sandi.
    await connection.execute(`DELETE FROM user_sessions WHERE user_id = ?`, [
      record.user_id,
    ]);

    await connection.execute(`DELETE FROM password_reset_otps WHERE id = ?`, [
      record.id,
    ]);

    await connection.commit();
    return { type: "success", userId: record.user_id };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}
