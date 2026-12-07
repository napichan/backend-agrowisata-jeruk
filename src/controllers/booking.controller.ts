import type { Request, Response } from "express";

import type { BookingStatus } from "../models/booking.model.js";
import {
  findBookingById,
  getBookingStats,
  listBookings,
  updateBookingStatus,
} from "../models/booking.model.js";

const STATUSES: BookingStatus[] = ["pending", "confirmed", "cancelled"];

// GET: Statistik pemesanan (harus dipasang sebelum route /:id)
export async function getBookingStatsHandler(_req: Request, res: Response) {
  try {
    const stats = await getBookingStats();

    return res.json({
      message: "Statistik pemesanan berhasil diambil.",
      data: stats,
    });
  } catch (error) {
    console.error("Gagal mengambil statistik pemesanan:", error);

    return res.status(500).json({
      message: "Gagal mengambil statistik pemesanan.",
    });
  }
}

// GET: Daftar pemesanan
export async function getBookings(req: Request, res: Response) {
  try {
    const status = String(req.query.status ?? "").trim();
    const search = String(req.query.search ?? "").trim();

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    if (status && !STATUSES.includes(status as BookingStatus)) {
      return res.status(400).json({
        message: "Filter status pemesanan tidak valid.",
      });
    }

    const { bookings, total } = await listBookings({
      status,
      search,
      limit,
      offset,
    });

    return res.json({
      message: "Daftar pemesanan berhasil diambil.",
      data: bookings,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Gagal mengambil daftar pemesanan:", error);

    return res.status(500).json({
      message: "Gagal mengambil daftar pemesanan.",
    });
  }
}

// GET: Detail pemesanan
export async function getBookingDetail(req: Request, res: Response) {
  const bookingId = Number(req.params.id);

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  try {
    const booking = await findBookingById(bookingId);

    if (!booking) {
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    return res.json({
      message: "Detail pemesanan berhasil diambil.",
      data: booking,
    });
  } catch (error) {
    console.error("Gagal mengambil detail pemesanan:", error);

    return res.status(500).json({
      message: "Gagal mengambil detail pemesanan.",
    });
  }
}

// PATCH: Ubah status pemesanan
export async function updateBookingStatusHandler(req: Request, res: Response) {
  const bookingId = Number(req.params.id);
  const status = String(req.body?.status ?? "");

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  if (!STATUSES.includes(status as BookingStatus)) {
    return res.status(400).json({
      message: "Status harus pending, confirmed, atau cancelled.",
    });
  }

  try {
    const result = await updateBookingStatus(
      bookingId,
      status as BookingStatus,
    );

    if (result.type === "not_found") {
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    const booking = await findBookingById(bookingId);

    return res.json({
      message: "Status pemesanan berhasil diperbarui.",
      data: booking ?? null,
    });
  } catch (error) {
    console.error("Gagal mengubah status pemesanan:", error);

    return res.status(500).json({
      message: "Gagal mengubah status pemesanan.",
    });
  }
}
