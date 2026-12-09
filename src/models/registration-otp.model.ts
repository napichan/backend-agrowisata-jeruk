import { timingSafeEqual } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type RegistrationOtpRow = RowDataPacket & {
  id: number;
  email: string;
  name: string;
  phone: string | null;
  password_hash: string;
  otp_hash: string;
  attempts: number;
  expires_at: Date;
  last_sent_at: Date;
  seconds_since_sent: number;
  is_expired: number;
};

export async function findRegistrationOtpByEmail(
  email: string,
): Promise<RegistrationOtpRow | undefined> {
  const [rows] = await db.execute<RegistrationOtpRow[]>(
    `SELECT
       id,
       email,
       name,
       phone,
       password_hash,
       otp_hash,
       attempts,
       expires_at,
       last_sent_at,
       TIMESTAMPDIFF(SECOND, last_sent_at, NOW()) AS seconds_since_sent,
       (expires_at <= NOW()) AS is_expired
     FROM registration_otps
     WHERE email = ?
     LIMIT 1`,
    [email],
  );

  return rows[0];
}

export async function upsertRegistrationOtp(input: {
  email: string;
  name: string;
  phone: string | null;
  passwordHash: string;
  otpHash: string;
  ttlSeconds: number;
}): Promise<void> {
  await db.execute(
    `INSERT INTO registration_otps
       (email, name, phone, password_hash, otp_hash, attempts, expires_at, last_sent_at, created_at, updated_at)
     VALUES
       (?, ?, ?, ?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND), NOW(), NOW(), NOW())
     ON DUPLICATE KEY UPDATE
       name = VALUES(name),
       phone = VALUES(phone),
       password_hash = VALUES(password_hash),
       otp_hash = VALUES(otp_hash),
       attempts = 0,
       expires_at = VALUES(expires_at),
       last_sent_at = NOW(),
       updated_at = NOW()`,
    [
      input.email,
      input.name,
      input.phone,
      input.passwordHash,
      input.otpHash,
      input.ttlSeconds,
    ],
  );
}

export async function updateRegistrationOtpCode(input: {
  email: string;
  otpHash: string;
  ttlSeconds: number;
}): Promise<boolean> {
  const [result] = await db.execute<ResultSetHeader>(
    `UPDATE registration_otps
     SET otp_hash = ?,
         attempts = 0,
         expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND),
         last_sent_at = NOW(),
         updated_at = NOW()
     WHERE email = ?`,
    [input.otpHash, input.ttlSeconds, input.email],
  );

  return result.affectedRows > 0;
}

export async function deleteRegistrationOtpByEmail(
  email: string,
): Promise<void> {
  await db.execute(`DELETE FROM registration_otps WHERE email = ?`, [email]);
}

export type VerifyRegistrationOtpResult =
  | { type: "not_found" }
  | { type: "expired" }
  | { type: "too_many_attempts" }
  | { type: "invalid_otp"; remainingAttempts: number }
  | { type: "email_exists" }
  | {
      type: "verified";
      userId: number;
      token: string;
      user: {
        id: number;
        name: string;
        email: string;
        phone: string | null;
        role: "user";
      };
    };

function hashesMatch(storedHex: string, candidateHex: string): boolean {
  const a = Buffer.from(storedHex, "utf8");
  const b = Buffer.from(candidateHex, "utf8");

  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function verifyAndCreateUserFromOtp(input: {
  email: string;
  otpHash: string;
  maxAttempts: number;
  buildSession: (userId: number) => {
    token: string;
    tokenHash: string;
    expiresAt: Date;
  };
}): Promise<VerifyRegistrationOtpResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<RegistrationOtpRow[]>(
      `SELECT
         id,
         email,
         name,
         phone,
         password_hash,
         otp_hash,
         attempts,
         expires_at,
         last_sent_at,
         TIMESTAMPDIFF(SECOND, last_sent_at, NOW()) AS seconds_since_sent,
         (expires_at <= NOW()) AS is_expired
       FROM registration_otps
       WHERE email = ?
       LIMIT 1
       FOR UPDATE`,
      [input.email],
    );

    const record = rows[0];

    if (!record) {
      await connection.rollback();
      return { type: "not_found" };
    }

    if (Number(record.is_expired) === 1) {
      await connection.rollback();
      return { type: "expired" };
    }

    if (record.attempts >= input.maxAttempts) {
      await connection.rollback();
      return { type: "too_many_attempts" };
    }

    if (!hashesMatch(record.otp_hash, input.otpHash)) {
      const nextAttempts = record.attempts + 1;

      await connection.execute(
        `UPDATE registration_otps
         SET attempts = ?, updated_at = NOW()
         WHERE id = ?`,
        [nextAttempts, record.id],
      );

      await connection.commit();

      return {
        type: "invalid_otp",
        remainingAttempts: Math.max(0, input.maxAttempts - nextAttempts),
      };
    }

    let userId: number;

    try {
      const [insertResult] = await connection.execute<ResultSetHeader>(
        `INSERT INTO users (name, email, phone, password, role, status)
         VALUES (?, ?, ?, ?, 'user', 'active')`,
        [record.name, record.email, record.phone, record.password_hash],
      );

      userId = insertResult.insertId;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ER_DUP_ENTRY"
      ) {
        await connection.execute(
          `DELETE FROM registration_otps WHERE id = ?`,
          [record.id],
        );
        await connection.commit();
        return { type: "email_exists" };
      }
      throw error;
    }

    const session = input.buildSession(userId);

    await connection.execute(
      `INSERT INTO user_sessions (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`,
      [userId, session.tokenHash, session.expiresAt],
    );

    await connection.execute(`DELETE FROM registration_otps WHERE id = ?`, [
      record.id,
    ]);

    await connection.commit();

    return {
      type: "verified",
      userId,
      token: session.token,
      user: {
        id: userId,
        name: record.name,
        email: record.email,
        phone: record.phone,
        role: "user",
      },
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
