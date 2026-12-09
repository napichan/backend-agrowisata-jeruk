import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

import { PAYMENT_PROOF_DIR } from "../middlewares/upload.middleware.js";
import {
  getSignedCloudinaryUrl,
  isCloudinaryProofPath,
} from "../services/cloudinary.service.js";
import { safeCreateNotificationByPaymentId } from "../models/notification.model.js";
import {
  findPaymentProofPath,
  listPayments,
  rejectPayment,
  reopenPayment,
  verifyPayment,
} from "../models/payment.model.js";

const PROOF_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

// GET: Daftar pembayaran untuk admin
export async function getPayments(req: Request, res: Response) {
  try {
    const requestedStatus =
      typeof req.query.status === "string" ? req.query.status : undefined;

    const allowedStatuses = ["pending", "verified", "rejected"];

    if (requestedStatus && !allowedStatuses.includes(requestedStatus)) {
      return res.status(400).json({
        message: "Filter status pembayaran tidak valid.",
      });
    }

    const payments = await listPayments(requestedStatus);

    return res.json({
      message: "Daftar pembayaran berhasil diambil.",
      total: payments.length,
      data: payments,
    });
  } catch (error) {
    console.error("Gagal mengambil daftar pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil daftar pembayaran.",
    });
  }
}

// GET: Kirim berkas bukti transfer (khusus admin yang sudah login).
// Berkas tidak lagi disajikan lewat static /uploads agar tidak bisa dibuka publik.
export async function getPaymentProof(req: Request, res: Response) {
  const paymentId = Number(req.params.id);

  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    return res.status(400).json({
      message: "ID pembayaran tidak valid.",
    });
  }

  try {
    const proofPath = await findPaymentProofPath(paymentId);

    if (!proofPath) {
      return res.status(404).json({
        message: "Bukti pembayaran tidak ditemukan.",
      });
    }

    if (isCloudinaryProofPath(proofPath)) {
      const signedUrl = getSignedCloudinaryUrl(proofPath);
      if (!signedUrl) {
        return res.status(503).json({
          message: "Konfigurasi penyimpanan media Cloudinary belum lengkap.",
        });
      }

      const upstream = await fetch(signedUrl);
      if (!upstream.ok) {
        return res.status(404).json({
          message: "Bukti pembayaran tidak ditemukan di penyimpanan media.",
        });
      }

      const contentType =
        upstream.headers.get("content-type") || "application/octet-stream";
      const arrayBuffer = await upstream.arrayBuffer();

      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      res.setHeader("X-Content-Type-Options", "nosniff");

      return res.send(Buffer.from(arrayBuffer));
    }

    const absolutePath = path.resolve(proofPath);
    const relative = path.relative(PAYMENT_PROOF_DIR, absolutePath);

    // Tolak path yang keluar dari folder bukti pembayaran (path traversal).
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      return res.status(404).json({
        message: "Bukti pembayaran tidak ditemukan.",
      });
    }

    const stat = await fs.promises.stat(absolutePath).catch(() => null);

    if (!stat?.isFile()) {
      return res.status(404).json({
        message: "Bukti pembayaran tidak ditemukan.",
      });
    }

    const extension = path.extname(absolutePath).toLowerCase();

    res.setHeader(
      "Content-Type",
      PROOF_MIME[extension] ?? "application/octet-stream",
    );
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${path.basename(absolutePath)}"`,
    );
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");

    return res.sendFile(absolutePath);
  } catch (error) {
    console.error("Gagal mengambil bukti pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil bukti pembayaran.",
    });
  }
}

// PATCH: Verifikasi pembayaran + buat satu tiket per booking
export async function verifyPaymentById(req: Request, res: Response) {
  const paymentId = Number(req.params.id);

  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    return res.status(400).json({
      message: "ID pembayaran tidak valid.",
    });
  }

  const qrSecret = process.env.TICKET_QR_SECRET;

  if (!qrSecret || qrSecret.length < 32) {
    return res.status(500).json({
      message: "Konfigurasi rahasia QR belum valid.",
    });
  }

  try {
    const result = await verifyPayment(
      paymentId,
      res.locals.adminId as number,
      qrSecret,
    );

    if (result.type === "not_found") {
      return res.status(404).json({
        message: "Pembayaran tidak ditemukan.",
      });
    }

    if (result.type === "already_processed") {
      return res.status(409).json({
        message: "Pembayaran sudah diproses sebelumnya.",
        status: result.status,
      });
    }

    if (result.type === "proof_missing") {
      return res.status(422).json({
        message:
          "Pembayaran transfer belum memiliki bukti, jadi tidak bisa diverifikasi.",
        reason: "proof_missing",
      });
    }

    if (result.type === "amount_mismatch") {
      return res.status(422).json({
        message: `Nominal pembayaran tidak cocok. Dibayar Rp${result.paid.toLocaleString("id-ID")}, seharusnya Rp${result.expected.toLocaleString("id-ID")}.`,
        reason: "amount_mismatch",
        paid_amount: result.paid,
        expected_amount: result.expected,
      });
    }

    if (result.type === "visit_date_passed") {
      return res.status(422).json({
        message:
          "Tanggal kunjungan sudah lewat. Pembayaran tidak bisa diverifikasi; tolak dan minta pengunjung mengajukan ulang.",
        reason: "visit_date_passed",
      });
    }

    await safeCreateNotificationByPaymentId({
      paymentId,
      type: "ticket",
      title: "E-Tiket Siap Digunakan!",
      description: `Pembayaran telah diverifikasi. Kode tiket ${result.ticketCode} sudah aktif di menu Tiket Saya.`,
    });

    return res.json({
      message: "Pembayaran berhasil diverifikasi dan tiket telah diproses.",
      payment_id: result.paymentId,
      booking_id: result.bookingId,
      status: "verified",
      booking_status: "confirmed",
      ticket: {
        ticket_code: result.ticketCode,
        status: result.ticketStatus,
        created: result.ticketCreated,
      },
    });
  } catch (error) {
    console.error("Gagal memverifikasi pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memverifikasi pembayaran.",
    });
  }
}

// PATCH: Tolak pembayaran
export async function rejectPaymentById(req: Request, res: Response) {
  const paymentId = Number(req.params.id);

  const reason =
    typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    return res.status(400).json({
      message: "ID pembayaran tidak valid.",
    });
  }

  if (!reason || reason.length > 500) {
    return res.status(400).json({
      message: "Alasan penolakan wajib diisi, maksimal 500 karakter.",
    });
  }

  try {
    const result = await rejectPayment(
      paymentId,
      res.locals.adminId as number,
      reason,
    );

    if (result.type === "not_found") {
      return res.status(404).json({
        message: "Pembayaran tidak ditemukan.",
      });
    }

    if (result.type === "already_processed") {
      return res.status(409).json({
        message: "Pembayaran sudah diproses sebelumnya.",
        status: result.status,
      });
    }

    await safeCreateNotificationByPaymentId({
      paymentId,
      type: "payment",
      title: "Pembayaran Ditolak",
      description: `Pembayaran ditolak oleh admin. Alasan: ${reason}`,
    });

    return res.json({
      message: "Pembayaran berhasil ditolak.",
      payment_id: result.paymentId,
      status: "rejected",
      rejection_reason: reason,
    });
  } catch (error) {
    console.error("Gagal menolak pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menolak pembayaran.",
    });
  }
}

// PATCH: Buka kembali pembayaran yang ditolak
export async function reopenPaymentById(req: Request, res: Response) {
  const paymentId = Number(req.params.id);

  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    return res.status(400).json({
      message: "ID pembayaran tidak valid.",
    });
  }

  try {
    const result = await reopenPayment(paymentId);

    if (result.type === "not_found") {
      return res.status(404).json({
        message: "Pembayaran tidak ditemukan.",
      });
    }

    if (result.type === "already_processed") {
      return res.status(409).json({
        message: "Hanya pembayaran ditolak yang bisa diajukan ulang.",
        status: result.status,
      });
    }

    return res.json({
      message: "Pembayaran dikembalikan ke menunggu verifikasi.",
      payment_id: result.paymentId,
      booking_id: result.bookingId,
      status: "pending",
      booking_status: "pending",
    });
  } catch (error) {
    console.error("Gagal membuka kembali pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memproses pembayaran.",
    });
  }
}
