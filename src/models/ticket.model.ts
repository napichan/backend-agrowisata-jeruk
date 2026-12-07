import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type TicketStatus = "active" | "used" | "cancelled";
export type ScanResult = "valid" | "invalid" | "already_used" | "cancelled";

export type AdminTicketRow = RowDataPacket & {
  id: number;
  ticket_code: string;
  status: TicketStatus;
  scanned_at: Date | null;
  created_at: Date;
  booking_id: number;
  booking_code: string;
  package_name: string;
  visit_date: Date;
  visitor_count: number;
  total_amount: string;
  booking_status: "pending" | "confirmed" | "cancelled";
  customer_name: string;
  customer_email: string;
};

export type ScanHistoryRow = RowDataPacket & {
  id: number;
  scanned_at: Date;
  result: ScanResult;
  ticket_code: string;
  booking_code: string;
  customer_name: string;
  admin_name: string | null;
};

type TicketScanLookupRow = RowDataPacket & {
  id: number;
  ticket_code: string;
  status: TicketStatus;
  scanned_at: Date | null;
  booking_id: number;
  booking_code: string;
  package_name: string;
  visit_date: Date;
  visitor_count: number;
  customer_name: string;
  customer_email: string;
  is_visit_day: number;
};

type CountRow = RowDataPacket & {
  total: number;
};

type StatusCountRow = RowDataPacket & {
  status: TicketStatus;
  total: number;
};

export type ScanTicketResult = {
  result: ScanResult;
  reason?: "wrong_date";
  ticket: {
    ticket_code: string;
    status: TicketStatus;
    booking_code: string;
    package_name: string;
    visit_date: Date;
    visitor_count: number;
    customer_name: string;
    customer_email: string;
    scanned_at: Date | null;
  } | null;
};

const TICKET_COLUMNS = `
  t.id,
  t.ticket_code,
  t.status,
  t.scanned_at,
  t.created_at,
  t.booking_id,
  b.booking_code,
  b.package_name,
  b.visit_date,
  b.visitor_count,
  b.total_amount,
  b.status AS booking_status,
  u.name AS customer_name,
  u.email AS customer_email
`;

const TICKET_JOINS = `
  FROM tickets t
  INNER JOIN bookings b ON b.id = t.booking_id
  INNER JOIN users u ON u.id = b.user_id
`;

// Daftar tiket untuk admin (opsional difilter status).
export async function listTickets(
  status: string,
  search: string,
  limit: number,
  offset: number,
): Promise<{ tickets: AdminTicketRow[]; total: number }> {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (status) {
    conditions.push("t.status = ?");
    params.push(status);
  }

  if (search) {
    conditions.push(
      "(t.ticket_code LIKE ? OR b.booking_code LIKE ? OR u.name LIKE ?)",
    );
    const keyword = `%${search}%`;
    params.push(keyword, keyword, keyword);
  }

  const whereClause = conditions.length > 0 ? conditions.join(" AND ") : "1 = 1";

  const [countRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     ${TICKET_JOINS}
     WHERE ${whereClause}`,
    params,
  );

  const [tickets] = await db.execute<AdminTicketRow[]>(
    `SELECT ${TICKET_COLUMNS}
     ${TICKET_JOINS}
     WHERE ${whereClause}
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  return {
    tickets,
    total: Number(countRows[0]?.total ?? 0),
  };
}

// Statistik tiket + jumlah scan hari ini.
export async function getTicketStats(): Promise<{
  active: number;
  used: number;
  cancelled: number;
  total: number;
  scansToday: number;
}> {
  const [rows] = await db.execute<StatusCountRow[]>(
    `SELECT status, COUNT(*) AS total
     FROM tickets
     GROUP BY status`,
  );

  const [todayRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM ticket_scans
     WHERE DATE(scanned_at) = CURDATE()`,
  );

  const stats = {
    active: 0,
    used: 0,
    cancelled: 0,
    total: 0,
    scansToday: Number(todayRows[0]?.total ?? 0),
  };

  for (const row of rows) {
    const count = Number(row.total ?? 0);

    if (row.status === "active") stats.active = count;
    if (row.status === "used") stats.used = count;
    if (row.status === "cancelled") stats.cancelled = count;

    stats.total += count;
  }

  return stats;
}

// Riwayat scan tiket terakhir.
export async function listTicketScans(limit: number): Promise<ScanHistoryRow[]> {
  const [rows] = await db.execute<ScanHistoryRow[]>(
    `SELECT
       s.id,
       s.scanned_at,
       s.result,
       t.ticket_code,
       b.booking_code,
       u.name AS customer_name,
       a.name AS admin_name
     FROM ticket_scans s
     INNER JOIN tickets t ON t.id = s.ticket_id
     INNER JOIN bookings b ON b.id = t.booking_id
     INNER JOIN users u ON u.id = b.user_id
     LEFT JOIN users a ON a.id = s.admin_id
     ORDER BY s.scanned_at DESC, s.id DESC
     LIMIT ?`,
    [limit],
  );

  return rows;
}

function serializeTicketRow(row: TicketScanLookupRow) {
  return {
    ticket_code: row.ticket_code,
    status: row.status,
    booking_code: row.booking_code,
    package_name: row.package_name,
    visit_date: row.visit_date,
    visitor_count: Number(row.visitor_count ?? 0),
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    scanned_at: row.scanned_at,
  };
}

// Validasi hasil scan QR tiket.
// Menerima kode tiket (mis. TKT-...) atau token QR mentah.
export async function scanTicket(
  rawCode: string,
  adminId: number,
  qrSecret: string,
): Promise<ScanTicketResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Cocokkan langsung dengan ticket_code lebih dulu.
    let [rows] = await connection.execute<TicketScanLookupRow[]>(
      `SELECT
         t.id,
         t.ticket_code,
         t.status,
         t.scanned_at,
         t.booking_id,
         b.booking_code,
         b.package_name,
         b.visit_date,
         b.visitor_count,
         (b.visit_date = CURDATE()) AS is_visit_day,
         u.name AS customer_name,
         u.email AS customer_email
       FROM tickets t
       INNER JOIN bookings b ON b.id = t.booking_id
       INNER JOIN users u ON u.id = b.user_id
       WHERE t.ticket_code = ?
       LIMIT 1
       FOR UPDATE`,
      [rawCode],
    );

    // Kalau tidak ketemu, anggap kode adalah token QR dan cocokkan hash-nya.
    if (!rows[0]) {
      const qrTokenHash = createHash("sha256").update(rawCode).digest("hex");

      [rows] = await connection.execute<TicketScanLookupRow[]>(
        `SELECT
           t.id,
           t.ticket_code,
           t.status,
           t.scanned_at,
           t.booking_id,
           b.booking_code,
           b.package_name,
           b.visit_date,
           b.visitor_count,
           (b.visit_date = CURDATE()) AS is_visit_day,
           u.name AS customer_name,
           u.email AS customer_email
         FROM tickets t
         INNER JOIN bookings b ON b.id = t.booking_id
         INNER JOIN users u ON u.id = b.user_id
         WHERE t.qr_token_hash = ?
         LIMIT 1
         FOR UPDATE`,
        [qrTokenHash],
      );
    }

    const ticket = rows[0];

    if (!ticket) {
      await connection.rollback();

      return {
        result: "invalid",
        ticket: null,
      };
    }

    let result: ScanResult;
    let reason: ScanTicketResult["reason"];

    if (ticket.status === "cancelled") {
      result = "cancelled";
    } else if (ticket.status === "used") {
      result = "already_used";
    } else if (Number(ticket.is_visit_day) !== 1) {
      // Tiket hanya boleh dipakai pada tanggal kunjungan yang tertera.
      result = "invalid";
      reason = "wrong_date";
    } else {
      result = "valid";

      await connection.execute(
        `UPDATE tickets
         SET status = 'used', scanned_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        [ticket.id],
      );
    }

    // Catat setiap percobaan scan (termasuk yang gagal) untuk audit.
    await connection.execute(
      `INSERT INTO ticket_scans (ticket_id, admin_id, result)
       VALUES (?, ?, ?)`,
      [ticket.id, adminId, result],
    );

    await connection.commit();

    // Baca ulang agar scanned_at yang ditampilkan sudah terisi.
    const [updatedRows] = await connection.execute<TicketScanLookupRow[]>(
      `SELECT
         t.id,
         t.ticket_code,
         t.status,
         t.scanned_at,
         t.booking_id,
         b.booking_code,
         b.package_name,
         b.visit_date,
         b.visitor_count,
         (b.visit_date = CURDATE()) AS is_visit_day,
         u.name AS customer_name,
         u.email AS customer_email
       FROM tickets t
       INNER JOIN bookings b ON b.id = t.booking_id
       INNER JOIN users u ON u.id = b.user_id
       WHERE t.id = ?
       LIMIT 1`,
      [ticket.id],
    );

    return {
      result,
      ...(reason ? { reason } : {}),
      ticket: updatedRows[0] ? serializeTicketRow(updatedRows[0]) : null,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Batalkan tiket yang belum pernah dipakai.
// ==========================================
// TIKET MILIK PENGGUNA (APLIKASI MOBILE)
// ==========================================

export type UserTicketRow = RowDataPacket & {
  id: number;
  ticket_code: string;
  status: TicketStatus;
  scanned_at: Date | null;
  created_at: Date;
  booking_id: number;
  booking_code: string;
  package_name: string;
  visit_date: Date;
  session: string | null;
  visitor_count: number;
  adult_count: number;
  child_count: number;
  total_amount: string;
  booking_status: "pending" | "confirmed" | "cancelled";
  contact_name: string | null;
  contact_phone: string | null;
};

const USER_TICKET_COLUMNS = `
  t.id,
  t.ticket_code,
  t.status,
  t.scanned_at,
  t.created_at,
  t.booking_id,
  b.booking_code,
  b.package_name,
  b.visit_date,
  b.session,
  b.visitor_count,
  b.adult_count,
  b.child_count,
  b.total_amount,
  b.status AS booking_status,
  b.contact_name,
  b.contact_phone
`;

const USER_TICKET_JOINS = `
  FROM tickets t
  INNER JOIN bookings b ON b.id = t.booking_id
`;

// Tiket yang sudah terbit untuk pengguna tersebut.
export async function listUserTickets(userId: number): Promise<UserTicketRow[]> {
  const [rows] = await db.execute<UserTicketRow[]>(
    `SELECT ${USER_TICKET_COLUMNS}
     ${USER_TICKET_JOINS}
     WHERE b.user_id = ?
     ORDER BY b.visit_date DESC, t.id DESC`,
    [userId],
  );

  return rows;
}

// Satu tiket milik pengguna, dicari lewat kode tiket.
export async function findUserTicketByCode(
  userId: number,
  ticketCode: string,
): Promise<UserTicketRow | undefined> {
  const [rows] = await db.execute<UserTicketRow[]>(
    `SELECT ${USER_TICKET_COLUMNS}
     ${USER_TICKET_JOINS}
     WHERE t.ticket_code = ? AND b.user_id = ?
     LIMIT 1`,
    [ticketCode, userId],
  );

  return rows[0];
}

export async function cancelTicket(
  ticketId: number,
): Promise<
  | { type: "not_found" }
  | { type: "used" }
  | { type: "cancelled"; ticketId: number }
> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<
      (RowDataPacket & { id: number; status: TicketStatus })[]
    >(
      `SELECT id, status
       FROM tickets
       WHERE id = ?
       FOR UPDATE`,
      [ticketId],
    );

    const ticket = rows[0];

    if (!ticket) {
      await connection.rollback();
      return { type: "not_found" };
    }

    if (ticket.status === "used") {
      await connection.rollback();
      return { type: "used" };
    }

    await connection.execute(
      `UPDATE tickets
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = ?`,
      [ticketId],
    );

    await connection.commit();

    return { type: "cancelled", ticketId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
