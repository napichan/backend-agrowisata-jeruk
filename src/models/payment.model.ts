import { createHash, createHmac, randomBytes } from "node:crypto";
import type { RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type PaymentStatus = "pending" | "verified" | "rejected";

export type AdminPaymentRow = RowDataPacket & {
  id: number;
  booking_id: number;
  payment_method: string;
  amount: number;
  proof_path: string | null;
  status: PaymentStatus;
  verified_by: number | null;
  verified_by_name: string | null;
  verified_at: Date | null;
  rejection_reason: string | null;
  created_at: Date;
  booking_code: string;
  package_name: string;
  visit_date: Date;
  visitor_count: number;
  customer_name: string;
  customer_email: string;
};

type PaymentVerificationRow = RowDataPacket & {
  id: number;
  booking_id: number;
  status: PaymentStatus;
  payment_method?: string | null;
  amount: string;
  proof_path: string | null;
  total_amount: string;
  paid_after_visit: number;
};

type ExistingTicketRow = RowDataPacket & {
  ticket_code: string;
  status: string;
};

type PaymentProofRow = RowDataPacket & {
  proof_path: string | null;
};

export type VerifyPaymentResult =
  | { type: "not_found" }
  | { type: "already_processed"; status: PaymentStatus }
  | { type: "proof_missing" }
  | { type: "amount_mismatch"; paid: number; expected: number }
  | { type: "visit_date_passed" }
  | {
      type: "verified";
      paymentId: number;
      bookingId: number;
      ticketCode: string;
      ticketStatus: string;
      ticketCreated: boolean;
    };

export type RejectPaymentResult =
  | { type: "not_found" }
  | { type: "already_processed"; status: PaymentStatus }
  | { type: "rejected"; paymentId: number };

export type ReopenPaymentResult =
  | { type: "not_found" }
  | { type: "already_processed"; status: PaymentStatus }
  | { type: "reopened"; paymentId: number; bookingId: number };

// Daftar pembayaran untuk admin (opsional difilter status).
export async function listPayments(
  status?: string,
): Promise<AdminPaymentRow[]> {
  let sql = `
    SELECT
      p.id,
      p.booking_id,
      p.payment_method,
      p.amount,
      p.proof_path,
      p.status,
      p.verified_by,
      a.name AS verified_by_name,
      p.verified_at,
      p.rejection_reason,
      p.created_at,
      b.booking_code,
      b.package_name,
      b.visit_date,
      b.visitor_count,
      u.name AS customer_name,
      u.email AS customer_email
    FROM payments p
    INNER JOIN bookings b ON b.id = p.booking_id
    INNER JOIN users u ON u.id = b.user_id
    LEFT JOIN users a ON a.id = p.verified_by
  `;

  const params: string[] = [];

  if (status) {
    sql += " WHERE p.status = ?";
    params.push(status);
  }

  sql += " ORDER BY p.created_at DESC";

  const [payments] = await db.execute<AdminPaymentRow[]>(sql, params);

  return payments;
}

// Path berkas bukti transfer milik satu pembayaran (null jika tidak ada).
export async function findPaymentProofPath(
  paymentId: number,
): Promise<string | null> {
  const [rows] = await db.execute<PaymentProofRow[]>(
    `SELECT proof_path FROM payments WHERE id = ? LIMIT 1`,
    [paymentId],
  );

  return rows[0]?.proof_path ?? null;
}

// Verifikasi pembayaran, konfirmasi booking, dan buat tiket (sekali per booking).
export async function verifyPayment(
  paymentId: number,
  adminId: number,
  qrSecret: string,
): Promise<VerifyPaymentResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Ambil pembayaran dan kunci baris selama transaksi.
    const [rows] = await connection.execute<PaymentVerificationRow[]>(
      `SELECT
         p.id,
         p.booking_id,
         p.status,
         p.payment_method,
         p.amount,
         p.proof_path,
         b.total_amount,
         (DATE(p.created_at) > b.visit_date) AS paid_after_visit
       FROM payments p
       INNER JOIN bookings b ON b.id = p.booking_id
       WHERE p.id = ?
       FOR UPDATE`,
      [paymentId],
    );

    const payment = rows[0];

    if (!payment) {
      await connection.rollback();

      return { type: "not_found" };
    }

    if (payment.status !== "pending") {
      await connection.rollback();

      return { type: "already_processed", status: payment.status };
    }

    // 1b. Pengaman verifikasi: transfer wajib punya bukti, nominal harus
    // cocok, dan pembayaran tidak boleh diverifikasi setelah tanggal
    // kunjungan. QRIS/tunai tidak punya bukti transfer, jadi boleh
    // diverifikasi admin langsung di loket.
    const isTransfer = (payment.payment_method ?? "")
      .toLowerCase()
      .includes("transfer");

    if (isTransfer && !payment.proof_path) {
      await connection.rollback();

      return { type: "proof_missing" };
    }

    const paid = Number(payment.amount);
    const expected = Number(payment.total_amount);

    if (!Number.isFinite(paid) || Math.abs(paid - expected) > 0.5) {
      await connection.rollback();

      return { type: "amount_mismatch", paid, expected };
    }

    if (Number(payment.paid_after_visit) === 1) {
      await connection.rollback();

      return { type: "visit_date_passed" };
    }

    // 2. Ubah status pembayaran menjadi verified.
    await connection.execute(
      `UPDATE payments
       SET status = 'verified',
           verified_by = ?,
           verified_at = NOW(),
           rejection_reason = NULL,
           updated_at = NOW()
       WHERE id = ?`,
      [adminId, paymentId],
    );

    // 3. Ubah status booking menjadi confirmed.
    await connection.execute(
      `UPDATE bookings
       SET status = 'confirmed',
           updated_at = NOW()
       WHERE id = ?`,
      [payment.booking_id],
    );

    // 4. Periksa apakah tiket untuk booking ini sudah ada.
    const [existingTickets] = await connection.execute<ExistingTicketRow[]>(
      `SELECT ticket_code, status
       FROM tickets
       WHERE booking_id = ?
       LIMIT 1
       FOR UPDATE`,
      [payment.booking_id],
    );

    let ticketCode: string;
    let ticketStatus = "active";
    let ticketCreated = false;

    const existingTicket = existingTickets[0];

    if (existingTicket) {
      // Gunakan tiket yang sudah ada.
      ticketCode = existingTicket.ticket_code;
      ticketStatus = existingTicket.status;
    } else {
      // 5. Buat kode tiket baru.
      ticketCode = `TKT-${Date.now()}-${randomBytes(4)
        .toString("hex")
        .toUpperCase()}`;

      // 6. Buat token QR menggunakan HMAC SHA256.
      const qrToken = createHmac("sha256", qrSecret)
        .update(ticketCode)
        .digest("hex");

      // 7. Simpan hash token QR, bukan token aslinya.
      const qrTokenHash = createHash("sha256").update(qrToken).digest("hex");

      await connection.execute(
        `INSERT INTO tickets
         (booking_id, ticket_code, qr_token_hash, status)
         VALUES (?, ?, ?, 'active')`,
        [payment.booking_id, ticketCode, qrTokenHash],
      );

      ticketCreated = true;
    }

    // 8. Simpan semua perubahan sekaligus.
    await connection.commit();

    return {
      type: "verified",
      paymentId,
      bookingId: payment.booking_id,
      ticketCode,
      ticketStatus,
      ticketCreated,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function rejectPayment(
  paymentId: number,
  adminId: number,
  reason: string,
): Promise<RejectPaymentResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<PaymentVerificationRow[]>(
      `SELECT id, booking_id, status
       FROM payments
       WHERE id = ?
       FOR UPDATE`,
      [paymentId],
    );

    const payment = rows[0];

    if (!payment) {
      await connection.rollback();

      return { type: "not_found" };
    }

    if (payment.status !== "pending") {
      await connection.rollback();

      return { type: "already_processed", status: payment.status };
    }

    await connection.execute(
      `UPDATE payments
       SET status = 'rejected',
           verified_by = ?,
           verified_at = NOW(),
           rejection_reason = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [adminId, reason, paymentId],
    );

    await connection.commit();

    return { type: "rejected", paymentId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function reopenPayment(
  paymentId: number,
): Promise<ReopenPaymentResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<PaymentVerificationRow[]>(
      `SELECT id, booking_id, status
       FROM payments
       WHERE id = ?
       FOR UPDATE`,
      [paymentId],
    );

    const payment = rows[0];

    if (!payment) {
      await connection.rollback();

      return { type: "not_found" };
    }

    if (payment.status !== "rejected") {
      await connection.rollback();

      return { type: "already_processed", status: payment.status };
    }

    await connection.execute(
      `UPDATE payments
       SET status = 'pending',
           verified_by = NULL,
           verified_at = NULL,
           rejection_reason = NULL,
           updated_at = NOW()
       WHERE id = ?`,
      [paymentId],
    );

    await connection.execute(
      `UPDATE bookings
       SET status = 'pending',
           updated_at = NOW()
       WHERE id = ?`,
      [payment.booking_id],
    );

    await connection.commit();

    return {
      type: "reopened",
      paymentId,
      bookingId: payment.booking_id,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
