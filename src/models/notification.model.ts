import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type NotificationType = "ticket" | "harvest" | "payment" | "voucher";

export type UserNotificationRow = RowDataPacket & {
  id: number;
  user_id: number;
  type: NotificationType;
  title: string;
  description: string;
  is_read: number | boolean;
  created_at: Date;
};

export async function listUserNotifications(
  userId: number,
  limit: number = 50,
): Promise<UserNotificationRow[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));

  const [rows] = await db.execute<UserNotificationRow[]>(
    `SELECT id, user_id, type, title, description, is_read, created_at
     FROM user_notifications
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    [userId, safeLimit],
  );

  return rows;
}

export async function createUserNotification(input: {
  userId: number;
  type: NotificationType;
  title: string;
  description: string;
}): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `INSERT INTO user_notifications (user_id, type, title, description)
     VALUES (?, ?, ?, ?)`,
    [
      input.userId,
      input.type,
      input.title.slice(0, 150),
      input.description,
    ],
  );

  return result.insertId;
}

export async function safeCreateUserNotification(input: {
  userId: number;
  type: NotificationType;
  title: string;
  description: string;
}): Promise<void> {
  try {
    await createUserNotification(input);
  } catch (error) {
    console.error("Gagal mencatat notifikasi pengguna:", error);
  }
}

export async function safeCreateNotificationByPaymentId(input: {
  paymentId: number;
  type: NotificationType;
  title: string;
  description: string;
}): Promise<void> {
  try {
    const [rows] = await db.execute<(RowDataPacket & { user_id: number })[]>(
      `SELECT b.user_id
       FROM payments p
       INNER JOIN bookings b ON b.id = p.booking_id
       WHERE p.id = ?
       LIMIT 1`,
      [input.paymentId],
    );

    const userId = rows[0]?.user_id;
    if (!userId) return;

    await createUserNotification({
      userId,
      type: input.type,
      title: input.title,
      description: input.description,
    });
  } catch (error) {
    console.error("Gagal mencatat notifikasi pembayaran:", error);
  }
}

export async function markNotificationRead(
  userId: number,
  notificationId: number,
): Promise<boolean> {
  const [result] = await db.execute<ResultSetHeader>(
    `UPDATE user_notifications
     SET is_read = 1
     WHERE id = ? AND user_id = ?`,
    [notificationId, userId],
  );

  return result.affectedRows > 0;
}

export async function markAllNotificationsRead(userId: number): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `UPDATE user_notifications
     SET is_read = 1
     WHERE user_id = ? AND is_read = 0`,
    [userId],
  );

  return result.affectedRows;
}

export async function deleteUserNotification(
  userId: number,
  notificationId: number,
): Promise<boolean> {
  const [result] = await db.execute<ResultSetHeader>(
    `DELETE FROM user_notifications
     WHERE id = ? AND user_id = ?`,
    [notificationId, userId],
  );

  return result.affectedRows > 0;
}

export async function deleteAllUserNotifications(
  userId: number,
): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `DELETE FROM user_notifications
     WHERE user_id = ?`,
    [userId],
  );

  return result.affectedRows;
}
