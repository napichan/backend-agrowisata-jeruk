import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

import {
  attachPaymentProof,
  cancelUserBooking,
  createUserBooking,
  findUserBookingById,
  listUserBookings,
  updateUserPaymentMethod,
  type UserBookingRow,
} from "../models/booking.model.js";
import { safeCreateUserNotification } from "../models/notification.model.js";
import {
  deleteCloudinaryAsset,
  isCloudinaryConfigured,
  uploadPaymentProofToCloudinary,
} from "../services/cloudinary.service.js";

const SESSIONS = ["08.00-10.00", "10.00-12.00", "12.00-14.00", "14.00-16.00"];

// Kode metode dari mobile dipetakan ke label yang tampil di web admin.
const PAYMENT_METHODS: Record<string, string> = {
  transfer: "Transfer Bank BRI",
  "transfer bank bri": "Transfer Bank BRI",
  qris: "QRIS",
  tunai: "Tunai di Loket",
  cash: "Tunai di Loket",
};

const MAX_VISITORS = 100;

// DATE dari mysql2 berupa objek Date; kirim balik sebagai YYYY-MM-DD.
function formatDateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function toIsoDate(value: Date): string {
  return formatDateOnly(value);
}

function serializeBooking(row: UserBookingRow) {
  return {
    id: row.id,
    booking_code: row.booking_code,
    package_id: row.package_id,
    package_name: row.package_name,
    visit_date: formatDateOnly(row.visit_date),
    session: row.session,
    visitor_count: Number(row.visitor_count ?? 0),
    adult_count: Number(row.adult_count ?? 0),
    child_count: Number(row.child_count ?? 0),
    contact_name: row.contact_name,
    contact_phone: row.contact_phone,
    total_amount: String(row.total_amount),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    payment: row.payment_id
      ? {
          id: row.payment_id,
          method: row.payment_method,
          amount: String(row.payment_amount ?? row.total_amount),
          status: row.payment_status,
          rejection_reason: row.payment_rejection_reason,
          has_proof: Boolean(row.payment_proof_path),
          proof_url: null,
        }
      : null,
    ticket: row.ticket_id
      ? {
          id: row.ticket_id,
          ticket_code: row.ticket_code,
          status: row.ticket_status,
        }
      : null,
  };
}

// Validasi tanggal kunjungan: format YYYY-MM-DD, bukan tanggal lampau.
function parseVisitDate(raw: unknown): string | null {
  const text = String(raw ?? "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;

  const [yearText, monthText, dayText] = text.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  if (text < toIsoDate(new Date())) return null;

  return text;
}

// POST /api/user/bookings
export async function createBookingForUser(req: Request, res: Response) {
  const userId = res.locals.userId as number;

  const packageId = Number(req.body?.package_id);
  const visitDate = parseVisitDate(req.body?.visit_date);
  const session = String(req.body?.session ?? "").trim();
  const adultCount = Number(req.body?.adult_count ?? 1);
  const childCount = Number(req.body?.child_count ?? 0);
  const contactName = String(req.body?.contact_name ?? "").trim();
  const contactPhone = String(req.body?.contact_phone ?? "").trim();
  const methodKey = String(req.body?.payment_method ?? "transfer")
    .trim()
    .toLowerCase();

  if (!Number.isSafeInteger(packageId) || packageId <= 0) {
    return res.status(400).json({
      message: "Paket wisata wajib dipilih.",
    });
  }

  if (!visitDate) {
    return res.status(400).json({
      message: "Tanggal kunjungan tidak valid atau sudah lewat.",
    });
  }

  if (!SESSIONS.includes(session)) {
    return res.status(400).json({
      message: `Sesi waktu tidak valid. Pilihan: ${SESSIONS.join(", ")}.`,
    });
  }

  if (!Number.isSafeInteger(adultCount) || adultCount < 1) {
    return res.status(400).json({
      message: "Minimal 1 pengunjung dewasa.",
    });
  }

  if (!Number.isSafeInteger(childCount) || childCount < 0) {
    return res.status(400).json({
      message: "Jumlah anak-anak tidak valid.",
    });
  }

  if (adultCount + childCount > MAX_VISITORS) {
    return res.status(400).json({
      message: `Jumlah pengunjung maksimal ${MAX_VISITORS} orang.`,
    });
  }

  if (contactName.length < 3 || contactName.length > 100) {
    return res.status(400).json({
      message: "Nama pemesan minimal 3 karakter dan maksimal 100 karakter.",
    });
  }

  if (!/^\+?[0-9\s-]{8,20}$/.test(contactPhone)) {
    return res.status(400).json({
      message: "Nomor HP pemesan tidak valid.",
    });
  }

  const paymentMethod = PAYMENT_METHODS[methodKey];

  if (!paymentMethod) {
    return res.status(400).json({
      message: "Metode pembayaran tidak valid. Pilihan: transfer, qris, tunai.",
    });
  }

  try {
    const result = await createUserBooking({
      userId,
      packageId,
      visitDate,
      session,
      adultCount,
      childCount,
      contactName,
      contactPhone,
      paymentMethod,
    });

    if (result.type === "package_not_found") {
      return res.status(404).json({
        message: "Paket wisata tidak ditemukan atau sedang tidak aktif.",
      });
    }

    await safeCreateUserNotification({
      userId,
      type: "ticket",
      title: `Pemesanan ${result.booking.booking_code} Dibuat`,
      description: `Paket ${result.booking.package_name} untuk ${formatDateOnly(result.booking.visit_date)} menunggu pembayaran.`,
    });

    return res.status(201).json({
      message: "Pemesanan berhasil dibuat. Silakan unggah bukti pembayaran.",
      data: serializeBooking(result.booking),
    });
  } catch (error) {
    console.error("Gagal membuat pemesanan pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat membuat pemesanan.",
    });
  }
}

// GET /api/user/bookings
export async function getMyBookings(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const bookings = await listUserBookings(userId);

    return res.json({
      message: "Daftar pemesanan berhasil diambil.",
      total: bookings.length,
      data: bookings.map(serializeBooking),
    });
  } catch (error) {
    console.error("Gagal mengambil pemesanan pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil daftar pemesanan.",
    });
  }
}

// GET /api/user/bookings/:id
export async function getMyBookingDetail(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const bookingId = Number(req.params.id);

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  try {
    const booking = await findUserBookingById(userId, bookingId);

    if (!booking) {
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    return res.json({
      message: "Detail pemesanan berhasil diambil.",
      data: serializeBooking(booking),
    });
  } catch (error) {
    console.error("Gagal mengambil detail pemesanan pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil detail pemesanan.",
    });
  }
}

// PATCH /api/user/bookings/:id/cancel
// Hanya booking yang masih menunggu pembayaran yang bisa dibatalkan.
export async function cancelMyBooking(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const bookingId = Number(req.params.id);

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  try {
    const result = await cancelUserBooking(userId, bookingId);

    if (result.type === "not_found") {
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    if (result.type === "not_cancellable") {
      return res.status(409).json({
        message:
          "Pemesanan ini sudah dikonfirmasi atau dibayar, jadi tidak bisa dibatalkan sendiri. Hubungi pengelola kebun.",
      });
    }

    await safeCreateUserNotification({
      userId,
      type: "ticket",
      title: "Pemesanan Dibatalkan",
      description: "Pemesanan Anda berhasil dibatalkan sesuai permintaan.",
    });

    return res.json({
      message: "Pemesanan berhasil dibatalkan.",
      data: { id: bookingId, status: "cancelled" },
    });
  } catch (error) {
    console.error("Gagal membatalkan pemesanan pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat membatalkan pemesanan.",
    });
  }
}

// PATCH /api/user/bookings/:id/payment-method
// Menyimpan metode bayar QRIS/tunai tanpa bukti transfer.
export async function setMyPaymentMethod(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const bookingId = Number(req.params.id);
  const methodKey = String(req.body?.payment_method ?? "")
    .trim()
    .toLowerCase();
  const paymentMethod = PAYMENT_METHODS[methodKey];

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  if (!paymentMethod) {
    return res.status(400).json({
      message: "Metode pembayaran tidak valid. Pilihan: transfer, qris, tunai.",
    });
  }

  try {
    const result = await updateUserPaymentMethod(
      userId,
      bookingId,
      paymentMethod,
    );

    if (result.type === "not_found") {
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    if (result.type === "booking_cancelled") {
      return res.status(409).json({
        message: "Pemesanan sudah dibatalkan.",
      });
    }

    if (result.type === "already_verified") {
      return res.status(409).json({
        message: "Pembayaran sudah diverifikasi, metode tidak dapat diubah.",
      });
    }

    return res.json({
      message: "Metode pembayaran disimpan.",
      data: serializeBooking(result.booking),
    });
  } catch (error) {
    console.error("Gagal menyimpan metode pembayaran pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menyimpan metode pembayaran.",
    });
  }
}

// POST /api/user/bookings/:id/payment (multipart/form-data, field "proof")
export async function uploadMyPaymentProof(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const bookingId = Number(req.params.id);
  const file = req.file;

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    if (file?.path) {
      await fs.promises.unlink(file.path).catch(() => {});
    }
    return res.status(400).json({ message: "ID pemesanan tidak valid." });
  }

  if (!file) {
    return res.status(400).json({
      message: "Bukti pembayaran wajib diunggah pada field 'proof'.",
    });
  }

  const methodKey = String(req.body?.payment_method ?? "transfer")
    .trim()
    .toLowerCase();
  const paymentMethod = PAYMENT_METHODS[methodKey] ?? PAYMENT_METHODS.transfer!;

  let proofPath = path
    .relative(process.cwd(), file.path)
    .split(path.sep)
    .join("/");
  let uploadedToCloudinary = false;

  try {
    if (isCloudinaryConfigured()) {
      const uploaded = await uploadPaymentProofToCloudinary(file.path, {
        bookingId,
        mimetype: file.mimetype,
      });
      proofPath = uploaded.proofPath;
      uploadedToCloudinary = true;
    }

    const result = await attachPaymentProof(
      userId,
      bookingId,
      proofPath,
      paymentMethod,
    );

    if (result.type === "not_found") {
      await fs.promises.unlink(file.path).catch(() => {});
      if (uploadedToCloudinary) await deleteCloudinaryAsset(proofPath);
      return res.status(404).json({ message: "Pemesanan tidak ditemukan." });
    }

    if (result.type === "booking_cancelled") {
      await fs.promises.unlink(file.path).catch(() => {});
      if (uploadedToCloudinary) await deleteCloudinaryAsset(proofPath);
      return res.status(409).json({
        message: "Pemesanan sudah dibatalkan, bukti pembayaran tidak diterima.",
      });
    }

    if (result.type === "already_verified") {
      await fs.promises.unlink(file.path).catch(() => {});
      if (uploadedToCloudinary) await deleteCloudinaryAsset(proofPath);
      return res.status(409).json({
        message: "Pembayaran sudah diverifikasi, bukti tidak dapat diubah.",
      });
    }

    await safeCreateUserNotification({
      userId,
      type: "payment",
      title: "Bukti Pembayaran Diterima",
      description: `Bukti pembayaran untuk kode ${result.booking.booking_code} sedang menunggu verifikasi admin.`,
    });

    return res.json({
      message: "Bukti pembayaran berhasil diunggah. Menunggu verifikasi admin.",
      data: serializeBooking(result.booking),
    });
  } catch (error) {
    await fs.promises.unlink(file.path).catch(() => {});
    if (uploadedToCloudinary) await deleteCloudinaryAsset(proofPath);
    console.error("Gagal menyimpan bukti pembayaran pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menyimpan bukti pembayaran.",
    });
  }
}
