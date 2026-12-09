import type { Request, Response } from "express";

import {
  deleteAllUserNotifications,
  deleteUserNotification,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type UserNotificationRow,
} from "../models/notification.model.js";

function serializeNotification(row: UserNotificationRow) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    is_read: Boolean(row.is_read),
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

// GET /api/user/notifications
export async function getMyNotifications(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const rows = await listUserNotifications(userId);
    const serialized = rows.map(serializeNotification);
    const unreadCount = serialized.filter((item) => !item.is_read).length;

    return res.json({
      message: "Daftar notifikasi berhasil diambil.",
      total: serialized.length,
      unread_count: unreadCount,
      data: serialized,
    });
  } catch (error) {
    console.error("Gagal mengambil notifikasi pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil notifikasi.",
    });
  }
}

// PATCH /api/user/notifications/read-all
export async function readAllMyNotifications(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const updated = await markAllNotificationsRead(userId);

    return res.json({
      message: "Semua notifikasi ditandai sudah dibaca.",
      updated,
    });
  } catch (error) {
    console.error("Gagal menandai semua notifikasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui notifikasi.",
    });
  }
}

// PATCH /api/user/notifications/:id/read
export async function readMyNotification(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const notificationId = Number(req.params.id);

  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    return res.status(400).json({ message: "ID notifikasi tidak valid." });
  }

  try {
    const found = await markNotificationRead(userId, notificationId);

    if (!found) {
      return res.status(404).json({ message: "Notifikasi tidak ditemukan." });
    }

    return res.json({
      message: "Notifikasi ditandai sudah dibaca.",
      id: notificationId,
    });
  } catch (error) {
    console.error("Gagal menandai notifikasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui notifikasi.",
    });
  }
}

// DELETE /api/user/notifications/:id
export async function removeMyNotification(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const notificationId = Number(req.params.id);

  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    return res.status(400).json({ message: "ID notifikasi tidak valid." });
  }

  try {
    const deleted = await deleteUserNotification(userId, notificationId);

    if (!deleted) {
      return res.status(404).json({ message: "Notifikasi tidak ditemukan." });
    }

    return res.json({
      message: "Notifikasi berhasil dihapus.",
      id: notificationId,
    });
  } catch (error) {
    console.error("Gagal menghapus notifikasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menghapus notifikasi.",
    });
  }
}

// DELETE /api/user/notifications
export async function removeAllMyNotifications(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const deleted = await deleteAllUserNotifications(userId);

    return res.json({
      message: "Semua notifikasi berhasil dihapus.",
      deleted,
    });
  } catch (error) {
    console.error("Gagal menghapus semua notifikasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menghapus semua notifikasi.",
    });
  }
}
