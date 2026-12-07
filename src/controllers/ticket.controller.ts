import type { Request, Response } from "express";

import type { TicketStatus } from "../models/ticket.model.js";
import {
  cancelTicket,
  getTicketStats,
  listTicketScans,
  listTickets,
  scanTicket,
} from "../models/ticket.model.js";

const STATUSES: TicketStatus[] = ["active", "used", "cancelled"];

// GET: Statistik tiket + scan hari ini
export async function getTicketStatsHandler(_req: Request, res: Response) {
  try {
    const stats = await getTicketStats();

    return res.json({
      message: "Statistik tiket berhasil diambil.",
      data: stats,
    });
  } catch (error) {
    console.error("Gagal mengambil statistik tiket:", error);

    return res.status(500).json({
      message: "Gagal mengambil statistik tiket.",
    });
  }
}

// GET: Daftar tiket
export async function getTickets(req: Request, res: Response) {
  try {
    const status = String(req.query.status ?? "").trim();
    const search = String(req.query.search ?? "").trim();

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    if (status && !STATUSES.includes(status as TicketStatus)) {
      return res.status(400).json({
        message: "Filter status tiket tidak valid.",
      });
    }

    const { tickets, total } = await listTickets(
      status,
      search,
      limit,
      offset,
    );

    return res.json({
      message: "Daftar tiket berhasil diambil.",
      data: tickets,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Gagal mengambil daftar tiket:", error);

    return res.status(500).json({
      message: "Gagal mengambil daftar tiket.",
    });
  }
}

// GET: Riwayat scan terakhir
export async function getTicketScans(req: Request, res: Response) {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const scans = await listTicketScans(limit);

    return res.json({
      message: "Riwayat scan berhasil diambil.",
      data: scans,
    });
  } catch (error) {
    console.error("Gagal mengambil riwayat scan:", error);

    return res.status(500).json({
      message: "Gagal mengambil riwayat scan.",
    });
  }
}

// POST: Validasi tiket hasil scan QR
export async function scanTicketHandler(req: Request, res: Response) {
  const code =
    typeof req.body?.code === "string" ? req.body.code.trim() : "";

  if (!code || code.length > 255) {
    return res.status(400).json({
      message: "Kode tiket wajib diisi.",
    });
  }

  const qrSecret = process.env.TICKET_QR_SECRET;

  if (!qrSecret || qrSecret.length < 32) {
    return res.status(500).json({
      message: "Konfigurasi rahasia QR belum valid.",
    });
  }

  try {
    const result = await scanTicket(
      code,
      res.locals.adminId as number,
      qrSecret,
    );

    if (result.reason === "wrong_date") {
      return res.status(422).json({
        message:
          "Tiket hanya bisa dipakai pada tanggal kunjungan yang tertera.",
        reason: "wrong_date",
        result: "invalid",
        ticket: result.ticket,
      });
    }

    if (result.result === "invalid") {
      return res.status(404).json({
        message: "Tiket tidak dikenali. Periksa kembali kode QR.",
        result: result.result,
        ticket: null,
      });
    }

    const messages: Record<string, string> = {
      valid: "Tiket valid. Silakan persilakan pengunjung masuk.",
      already_used: "Tiket ini sudah pernah dipakai.",
      cancelled: "Tiket ini sudah dibatalkan.",
    };

    return res.json({
      message: messages[result.result],
      result: result.result,
      ticket: result.ticket,
    });
  } catch (error) {
    console.error("Gagal memvalidasi tiket:", error);

    return res.status(500).json({
      message: "Gagal memvalidasi tiket.",
    });
  }
}

// PATCH: Batalkan tiket
export async function cancelTicketHandler(req: Request, res: Response) {
  const ticketId = Number(req.params.id);

  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
    return res.status(400).json({ message: "ID tiket tidak valid." });
  }

  try {
    const result = await cancelTicket(ticketId);

    if (result.type === "not_found") {
      return res.status(404).json({ message: "Tiket tidak ditemukan." });
    }

    if (result.type === "used") {
      return res.status(409).json({
        message: "Tiket yang sudah dipakai tidak bisa dibatalkan.",
      });
    }

    return res.json({
      message: "Tiket berhasil dibatalkan.",
      id: result.ticketId,
    });
  } catch (error) {
    console.error("Gagal membatalkan tiket:", error);

    return res.status(500).json({
      message: "Gagal membatalkan tiket.",
    });
  }
}
