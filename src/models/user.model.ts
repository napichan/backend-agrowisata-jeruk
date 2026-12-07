import type { RowDataPacket, ResultSetHeader } from "mysql2";

import { db, prisma } from "../config/database.js";

export type UserAccountRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  password: string;
  role: "admin" | "user";
  status: "active" | "inactive" | "blocked";
};

// Dipakai saat login admin maupun pengguna.
export async function findUserAccountByEmail(
  email: string,
): Promise<UserAccountRow | undefined> {
  const [rows] = await db.execute<UserAccountRow[]>(
    `SELECT id, name, email, phone, password, role, status
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email],
  );

  return rows[0];
}

export async function findAdminProfileById(userId: number) {
  return prisma.users.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
    },
  });
}

export async function findUserProfileById(userId: number) {
  return prisma.users.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      created_at: true,
    },
  });
}

export type UpdateUserProfileInput = {
  name: string;
  email: string;
  phone: string | null;
};

// Ubah data profil pengguna. Email tetap harus unik.
export async function updateUserProfile(
  userId: number,
  input: UpdateUserProfileInput,
): Promise<void> {
  await db.execute(
    `UPDATE users
     SET name = ?, email = ?, phone = ?, updated_at = NOW()
     WHERE id = ?`,
    [input.name, input.email, input.phone, userId],
  );
}

export type UserProfileStats = {
  activeTickets: number;
  totalVisits: number;
  totalSpent: number;
};

// Statistik ringkas untuk halaman profil aplikasi mobile.
export async function getUserProfileStats(
  userId: number,
): Promise<UserProfileStats> {
  const [rows] = await db.execute<
    (RowDataPacket & {
      active_tickets: string | number;
      total_visits: string | number;
      total_spent: string | null;
    })[]
  >(
    `SELECT
       (SELECT COUNT(*)
        FROM tickets t
        INNER JOIN bookings b ON b.id = t.booking_id
        WHERE b.user_id = ? AND t.status = 'active') AS active_tickets,
       (SELECT COUNT(*)
        FROM bookings b
        WHERE b.user_id = ? AND b.status = 'confirmed') AS total_visits,
       COALESCE((SELECT SUM(p.amount)
        FROM payments p
        INNER JOIN bookings b ON b.id = p.booking_id
        WHERE b.user_id = ? AND p.status = 'verified'), 0) AS total_spent`,
    [userId, userId, userId],
  );

  const stats = rows[0];

  return {
    activeTickets: Number(stats?.active_tickets ?? 0),
    totalVisits: Number(stats?.total_visits ?? 0),
    totalSpent: Number(stats?.total_spent ?? 0),
  };
}

export type CreateUserWithSessionInput = {
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  // Token dibuat setelah id user diketahui, agar subject token valid.
  buildSession: (userId: number) => {
    token: string;
    tokenHash: string;
    expiresAt: Date;
  };
};

// Registrasi pengguna sekaligus membuat sesi login dalam satu transaksi.
export async function createUserWithSession(
  input: CreateUserWithSessionInput,
): Promise<{ userId: number; token: string }> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO users (name, email, phone, password, role, status)
       VALUES (?, ?, ?, ?, 'user', 'active')`,
      [input.name, input.email, input.phone, input.passwordHash],
    );

    const userId = result.insertId;
    const session = input.buildSession(userId);

    await connection.execute(
      `INSERT INTO user_sessions (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`,
      [userId, session.tokenHash, session.expiresAt],
    );

    await connection.commit();

    return { userId, token: session.token };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Pemeriksaan status akun yang dipakai middleware autentikasi.
export async function findUserAccessStatus(userId: number) {
  return prisma.users.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      status: true,
    },
  });
}
