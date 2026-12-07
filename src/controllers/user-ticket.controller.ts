import { createHmac } from "node:crypto";
import type { Request, Response } from "express";

import {
  findUserTicketByCode,
  listUserTickets,
  type UserTicketRow,
} from "../models/ticket.model.js";

function formatDateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// Token QR harus sama dengan yang dihitung admin saat scan:
// HMAC-SHA256(ticket_code, TICKET_QR_SECRET) dalam bentuk hex.
function buildQrToken(ticketCode: string): string | null {
  const secret = process.env.TICKET_QR_SECRET;

  if (!secret || secret.length < 32) return null;

  return createHmac("sha256", secret).update(ticketCode).digest("hex");
}

function serializeTicket(row: UserTicketRow) {
  return {
    id: row.id,
    ticket_code: row.ticket_code,
    status: row.status,
    scanned_at: row.scanned_at,
    created_at: row.created_at,
    booking_id: row.booking_id,
    booking_code: row.booking_code,
    package_name: row.package_name,
    visit_date: formatDateOnly(row.visit_date),
    session: row.session,
    visitor_count: Number(row.visitor_count ?? 0),
    adult_count: Number(row.adult_count ?? 0),
    child_count: Number(row.child_count ?? 0),
    total_amount: String(row.total_amount),
    booking_status: row.booking_status,
    contact_name: row.contact_name,
    contact_phone: row.contact_phone,
    qr_token: buildQrToken(row.ticket_code),
  };
}

// GET /api/user/tickets
export async function getMyTickets(_req: Request, res: Response) {
  const userId = res.locals.userId as number;

  try {
    const tickets = await listUserTickets(userId);

    return res.json({
      message: "Daftar tiket berhasil diambil.",
      total: tickets.length,
      data: tickets.map(serializeTicket),
    });
  } catch (error) {
    console.error("Gagal mengambil tiket pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil daftar tiket.",
    });
  }
}

// GET /api/user/tickets/:code
export async function getMyTicketDetail(req: Request, res: Response) {
  const userId = res.locals.userId as number;
  const ticketCode = String(req.params.code ?? "").trim();

  if (!ticketCode) {
    return res.status(400).json({ message: "Kode tiket wajib diisi." });
  }

  try {
    const ticket = await findUserTicketByCode(userId, ticketCode);

    if (!ticket) {
      return res.status(404).json({ message: "Tiket tidak ditemukan." });
    }

    return res.json({
      message: "Detail tiket berhasil diambil.",
      data: serializeTicket(ticket),
    });
  } catch (error) {
    console.error("Gagal mengambil detail tiket pengguna:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil detail tiket.",
    });
  }
}
