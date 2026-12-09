import type { RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type ManagedUserRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  role: "admin" | "user";
  status: "active" | "inactive" | "blocked";
  created_at: Date;
  updated_at: Date;
  last_login_at: Date | null;
};

type CountRow = RowDataPacket & {
  total: number;
};

type RoleCountRow = RowDataPacket & {
  role: string;
  total: number;
};

type UserStatusRow = RowDataPacket & {
  id: number;
  status: "active" | "inactive" | "blocked";
};

// Login terakhir diambil dari sesi admin/pengguna yang tersimpan di database.
const LAST_LOGIN_COLUMN = `
  NULLIF(
    GREATEST(
      COALESCE((SELECT MAX(s.created_at) FROM admin_sessions s WHERE s.user_id = users.id), '1970-01-01 00:00:00'),
      COALESCE((SELECT MAX(s.created_at) FROM user_sessions s WHERE s.user_id = users.id), '1970-01-01 00:00:00')
    ),
    '1970-01-01 00:00:00'
  ) AS last_login_at
`;

export type ManagedUserFilter = {
  search: string;
  statuses: string[];
  role: string;
  limit: number;
  offset: number;
};

// Daftar pengguna dengan pencarian, filter status/role, dan pagination.
export async function listManagedUsers(
  filter: ManagedUserFilter,
): Promise<{ users: ManagedUserRow[]; total: number }> {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.role) {
    conditions.push("role = ?");
    params.push(filter.role);
  }

  if (filter.search) {
    conditions.push("(name LIKE ? OR email LIKE ?)");
    params.push(`%${filter.search}%`, `%${filter.search}%`);
  }

  if (filter.statuses.length > 0) {
    conditions.push(
      `status IN (${filter.statuses.map(() => "?").join(", ")})`,
    );
    params.push(...filter.statuses);
  }

  if (conditions.length === 0) {
    conditions.push("1 = 1");
  }

  const whereClause = conditions.join(" AND ");

  const [countRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM users
     WHERE ${whereClause}`,
    params,
  );

  const [users] = await db.execute<ManagedUserRow[]>(
    `SELECT id, name, email, role, status, created_at, updated_at,
            ${LAST_LOGIN_COLUMN}
     FROM users
     WHERE ${whereClause}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, filter.limit, filter.offset],
  );

  return {
    users,
    total: Number(countRows[0]?.total ?? 0),
  };
}

// Statistik ringkas pengguna per role.
export async function getManagedUserStats(): Promise<{
  admin: number;
  user: number;
  total: number;
  inactive: number;
}> {
  const [rows] = await db.execute<RoleCountRow[]>(
    `SELECT role, COUNT(*) AS total
     FROM users
     GROUP BY role`,
  );

  const [inactiveRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM users
     WHERE status IN ('inactive', 'blocked')`,
  );

  const stats = {
    admin: 0,
    user: 0,
    total: 0,
    inactive: 0,
  };

  for (const row of rows) {
    const count = Number(row.total ?? 0);

    if (row.role === "admin") stats.admin = count;
    if (row.role === "user") stats.user = count;

    stats.total += count;
  }

  stats.inactive = Number(inactiveRows[0]?.total ?? 0);

  return stats;
}

export async function findManagedUserById(
  userId: number,
): Promise<ManagedUserRow | undefined> {
  const [users] = await db.execute<ManagedUserRow[]>(
    `SELECT id, name, email, role, status, created_at, updated_at,
            ${LAST_LOGIN_COLUMN}
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [userId],
  );

  return users[0];
}

export async function findManagedUserStatus(
  userId: number,
): Promise<UserStatusRow | undefined> {
  const [users] = await db.execute<UserStatusRow[]>(
    `SELECT id, status
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [userId],
  );

  return users[0];
}

export async function updateManagedUserStatus(
  userId: number,
  status: string,
): Promise<number> {
  const [result] = await db.execute(
    `UPDATE users
     SET status = ?, updated_at = NOW()
     WHERE id = ?`,
    [status, userId],
  );

  return (result as { affectedRows: number }).affectedRows;
}

export type ManagedUserChanges = {
  name?: string;
  email?: string;
  role?: "admin" | "user";
};

export async function updateManagedUser(
  userId: number,
  changes: ManagedUserChanges,
): Promise<void> {
  const sets: string[] = [];
  const params: (string | number)[] = [];

  if (changes.name !== undefined) {
    sets.push("name = ?");
    params.push(changes.name);
  }

  if (changes.email !== undefined) {
    sets.push("email = ?");
    params.push(changes.email);
  }

  if (changes.role !== undefined) {
    sets.push("role = ?");
    params.push(changes.role);
  }

  sets.push("updated_at = NOW()");

  await db.execute(
    `UPDATE users
     SET ${sets.join(", ")}
     WHERE id = ?`,
    [...params, userId],
  );
}

export type DeleteManagedUserResult =
  | { type: "not_found" }
  | { type: "self_delete" }
  | { type: "last_admin" }
  | { type: "deleted"; proofPaths: string[] };

export async function deleteManagedUser(
  targetUserId: number,
  actingAdminId: number,
): Promise<DeleteManagedUserResult> {
  if (targetUserId === actingAdminId) {
    return { type: "self_delete" };
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [targetRows] = await connection.execute<
      Array<
        RowDataPacket & {
          id: number;
          email: string;
          role: "admin" | "user";
          status: "active" | "inactive" | "blocked";
        }
      >
    >(
      `SELECT id, email, role, status
       FROM users
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [targetUserId],
    );

    const target = targetRows[0];
    if (!target) {
      await connection.commit();
      return { type: "not_found" };
    }

    if (target.role === "admin" && target.status === "active") {
      const [adminCountRows] = await connection.execute<CountRow[]>(
        `SELECT COUNT(*) AS total
         FROM users
         WHERE role = 'admin' AND status = 'active' AND id != ?`,
        [targetUserId],
      );
      if (Number(adminCountRows[0]?.total ?? 0) === 0) {
        await connection.commit();
        return { type: "last_admin" };
      }
    }

    const [proofRows] = await connection.execute<
      Array<RowDataPacket & { proof_path: string }>
    >(
      `SELECT p.proof_path
       FROM payments p
       INNER JOIN bookings b ON b.id = p.booking_id
       WHERE b.user_id = ? AND p.proof_path IS NOT NULL`,
      [targetUserId],
    );
    const proofPaths = proofRows
      .map((r) => r.proof_path)
      .filter((p): p is string => Boolean(p && p.trim()));

    // Hapus data turunan yang memakai ON DELETE RESTRICT sebelum menghapus users.
    await connection.execute(
      `DELETE p
       FROM payments p
       INNER JOIN bookings b ON b.id = p.booking_id
       WHERE b.user_id = ?`,
      [targetUserId],
    );
    await connection.execute(`DELETE FROM bookings WHERE user_id = ?`, [
      targetUserId,
    ]);
    await connection.execute(
      `DELETE FROM registration_otps WHERE email = ?`,
      [target.email],
    );
    await connection
      .execute(`DELETE FROM password_reset_otps WHERE user_id = ?`, [
        targetUserId,
      ])
      .catch(() => {});

    await connection.execute(`DELETE FROM users WHERE id = ?`, [targetUserId]);

    await connection.commit();
    return { type: "deleted", proofPaths };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}
