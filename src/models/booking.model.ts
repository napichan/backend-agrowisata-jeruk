import { randomBytes } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type BookingStatus = "pending" | "confirmed" | "cancelled";

export type AdminBookingRow = RowDataPacket & {
  id: number;
  booking_code: string;
  user_id: number;
  package_id: number | null;
  package_name: string;
  visit_date: Date;
  session: string | null;
  visitor_count: number;
  adult_count: number;
  child_count: number;
  contact_name: string | null;
  contact_phone: string | null;
  total_amount: string;
  status: BookingStatus;
  created_at: Date;
  updated_at: Date;
  customer_name: string;
  customer_email: string;
  payment_id: number | null;
  payment_method: string | null;
  payment_status: "pending" | "verified" | "rejected" | null;
  payment_proof_path: string | null;
  payment_created_at: Date | null;
  ticket_id: number | null;
  ticket_code: string | null;
  ticket_status: "active" | "used" | "cancelled" | null;
};

type CountRow = RowDataPacket & {
  total: number;
};

type StatusCountRow = RowDataPacket & {
  status: BookingStatus;
  total: number;
};

type BookingStatusRow = RowDataPacket & {
  id: number;
  status: BookingStatus;
};

export type BookingFilter = {
  status: string;
  search: string;
  limit: number;
  offset: number;
};

const BOOKING_COLUMNS = `
  b.id,
  b.booking_code,
  b.user_id,
  b.package_id,
  b.package_name,
  b.visit_date,
  b.session,
  b.visitor_count,
  b.adult_count,
  b.child_count,
  b.contact_name,
  b.contact_phone,
  b.total_amount,
  b.status,
  b.created_at,
  b.updated_at,
  u.name AS customer_name,
  u.email AS customer_email,
  p.id AS payment_id,
  p.payment_method,
  p.status AS payment_status,
  p.proof_path AS payment_proof_path,
  p.created_at AS payment_created_at,
  t.id AS ticket_id,
  t.ticket_code,
  t.status AS ticket_status
`;

const BOOKING_JOINS = `
  FROM bookings b
  INNER JOIN users u ON u.id = b.user_id
  LEFT JOIN payments p ON p.booking_id = b.id
  LEFT JOIN tickets t ON t.booking_id = b.id
`;

// Daftar pemesanan dengan pencarian, filter status, dan paginasi.
export async function listBookings(
  filter: BookingFilter,
): Promise<{ bookings: AdminBookingRow[]; total: number }> {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.status) {
    conditions.push("b.status = ?");
    params.push(filter.status);
  }

  if (filter.search) {
    conditions.push(
      "(b.booking_code LIKE ? OR b.package_name LIKE ? OR u.name LIKE ? OR u.email LIKE ?)",
    );
    const keyword = `%${filter.search}%`;
    params.push(keyword, keyword, keyword, keyword);
  }

  const whereClause = conditions.length > 0 ? conditions.join(" AND ") : "1 = 1";

  const [countRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM bookings b
     INNER JOIN users u ON u.id = b.user_id
     WHERE ${whereClause}`,
    params,
  );

  const [bookings] = await db.execute<AdminBookingRow[]>(
    `SELECT ${BOOKING_COLUMNS}
     ${BOOKING_JOINS}
     WHERE ${whereClause}
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filter.limit, filter.offset],
  );

  return {
    bookings,
    total: Number(countRows[0]?.total ?? 0),
  };
}

// Statistik ringkas pemesanan untuk kartu halaman admin.
export async function getBookingStats(): Promise<{
  pending: number;
  confirmed: number;
  cancelled: number;
  total: number;
  totalAmount: string;
}> {
  const [rows] = await db.execute<StatusCountRow[]>(
    `SELECT status, COUNT(*) AS total
     FROM bookings
     GROUP BY status`,
  );

  const [amountRows] = await db.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(total_amount), 0) AS total
     FROM bookings
     WHERE status <> 'cancelled'`,
  );

  const stats = {
    pending: 0,
    confirmed: 0,
    cancelled: 0,
    total: 0,
    totalAmount: String(amountRows[0]?.total ?? "0"),
  };

  for (const row of rows) {
    const count = Number(row.total ?? 0);

    if (row.status === "pending") stats.pending = count;
    if (row.status === "confirmed") stats.confirmed = count;
    if (row.status === "cancelled") stats.cancelled = count;

    stats.total += count;
  }

  return stats;
}

export async function findBookingById(
  bookingId: number,
): Promise<AdminBookingRow | undefined> {
  const [rows] = await db.execute<AdminBookingRow[]>(
    `SELECT ${BOOKING_COLUMNS}
     ${BOOKING_JOINS}
     WHERE b.id = ?
     LIMIT 1`,
    [bookingId],
  );

  return rows[0];
}

// Ubah status pemesanan. Membatalkan booking ikut membatalkan tiket aktifnya.
export async function updateBookingStatus(
  bookingId: number,
  status: BookingStatus,
): Promise<
  | { type: "not_found" }
  | { type: "updated"; bookingId: number; status: BookingStatus }
> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<BookingStatusRow[]>(
      `SELECT id, status
       FROM bookings
       WHERE id = ?
       FOR UPDATE`,
      [bookingId],
    );

    if (!rows[0]) {
      await connection.rollback();
      return { type: "not_found" };
    }

    await connection.execute(
      `UPDATE bookings
       SET status = ?, updated_at = NOW()
       WHERE id = ?`,
      [status, bookingId],
    );

    if (status === "cancelled") {
      await connection.execute(
        `UPDATE tickets
         SET status = 'cancelled', updated_at = NOW()
         WHERE booking_id = ? AND status = 'active'`,
        [bookingId],
      );
    }

    await connection.commit();

    return { type: "updated", bookingId, status };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// ==========================================
// PEMESANAN DARI APLIKASI MOBILE
// ==========================================

export type UserBookingRow = RowDataPacket & {
  id: number;
  booking_code: string;
  package_id: number | null;
  package_name: string;
  visit_date: Date;
  session: string | null;
  visitor_count: number;
  adult_count: number;
  child_count: number;
  contact_name: string | null;
  contact_phone: string | null;
  total_amount: string;
  status: BookingStatus;
  created_at: Date;
  updated_at: Date;
  payment_id: number | null;
  payment_method: string | null;
  payment_amount: string | null;
  payment_status: "pending" | "verified" | "rejected" | null;
  payment_proof_path: string | null;
  payment_rejection_reason: string | null;
  ticket_id: number | null;
  ticket_code: string | null;
  ticket_status: "active" | "used" | "cancelled" | null;
};

const USER_BOOKING_COLUMNS = `
  b.id,
  b.booking_code,
  b.package_id,
  b.package_name,
  b.visit_date,
  b.session,
  b.visitor_count,
  b.adult_count,
  b.child_count,
  b.contact_name,
  b.contact_phone,
  b.total_amount,
  b.status,
  b.created_at,
  b.updated_at,
  p.id AS payment_id,
  p.payment_method,
  p.amount AS payment_amount,
  p.status AS payment_status,
  p.proof_path AS payment_proof_path,
  p.rejection_reason AS payment_rejection_reason,
  t.id AS ticket_id,
  t.ticket_code,
  t.status AS ticket_status
`;

const USER_BOOKING_JOINS = `
  FROM bookings b
  LEFT JOIN payments p ON p.booking_id = b.id
  LEFT JOIN tickets t ON t.booking_id = b.id
`;

// Semua pemesanan milik satu pengguna, terbaru lebih dulu.
export async function listUserBookings(
  userId: number,
): Promise<UserBookingRow[]> {
  const [rows] = await db.execute<UserBookingRow[]>(
    `SELECT ${USER_BOOKING_COLUMNS}
     ${USER_BOOKING_JOINS}
     WHERE b.user_id = ?
     ORDER BY b.created_at DESC, b.id DESC`,
    [userId],
  );

  return rows;
}

// Detail satu pemesanan, hanya jika benar milik pengguna tersebut.
export async function findUserBookingById(
  userId: number,
  bookingId: number,
): Promise<UserBookingRow | undefined> {
  const [rows] = await db.execute<UserBookingRow[]>(
    `SELECT ${USER_BOOKING_COLUMNS}
     ${USER_BOOKING_JOINS}
     WHERE b.id = ? AND b.user_id = ?
     LIMIT 1`,
    [bookingId, userId],
  );

  return rows[0];
}

export type CreateUserBookingInput = {
  userId: number;
  packageId: number;
  visitDate: string;
  session: string;
  adultCount: number;
  childCount: number;
  contactName: string;
  contactPhone: string;
  paymentMethod: string;
};

// Membuat pemesanan + tagihan pembayaran pending dalam satu transaksi.
// Harga selalu diambil dari tabel packages, bukan dari aplikasi mobile.
export async function createUserBooking(
  input: CreateUserBookingInput,
): Promise<
  | { type: "package_not_found" }
  | { type: "created"; booking: UserBookingRow }
> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [packageRows] = await connection.execute<
      (RowDataPacket & { id: number; name: string; price: string })[]
    >(
      `SELECT id, name, price
       FROM packages
       WHERE id = ? AND status = 'active'
       LIMIT 1`,
      [input.packageId],
    );

    const paket = packageRows[0];

    if (!paket) {
      await connection.rollback();
      return { type: "package_not_found" };
    }

    const totalAmount = Number(paket.price) * input.adultCount;

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      await connection.rollback();
      return { type: "package_not_found" };
    }

    // Kode unik: BKG-YYYYMMDD-XXXXXXXX
    const tanggal = input.visitDate.replaceAll("-", "");
    const bookingCode = `BKG-${tanggal}-${randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    const visitorCount = input.adultCount + input.childCount;

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO bookings
       (booking_code, user_id, package_id, package_name, visit_date, session,
        visitor_count, adult_count, child_count, contact_name, contact_phone,
        total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingCode,
        input.userId,
        paket.id,
        paket.name,
        input.visitDate,
        input.session,
        visitorCount,
        input.adultCount,
        input.childCount,
        input.contactName,
        input.contactPhone,
        totalAmount,
      ],
    );

    const bookingId = result.insertId;

    await connection.execute(
      `INSERT INTO payments (booking_id, payment_method, amount, status)
       VALUES (?, ?, ?, 'pending')`,
      [bookingId, input.paymentMethod, totalAmount],
    );

    await connection.commit();

    const [rows] = await connection.execute<UserBookingRow[]>(
      `SELECT ${USER_BOOKING_COLUMNS}
       ${USER_BOOKING_JOINS}
       WHERE b.id = ?
       LIMIT 1`,
      [bookingId],
    );

    return { type: "created", booking: rows[0]! };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export type CancelUserBookingResult =
  | { type: "not_found" }
  | { type: "not_cancellable" }
  | { type: "cancelled" };

// Pengguna hanya boleh membatalkan booking yang belum dibayar/dikonfirmasi.
export async function cancelUserBooking(
  userId: number,
  bookingId: number,
): Promise<CancelUserBookingResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<
      (RowDataPacket & {
        status: BookingStatus;
        payment_status: "pending" | "verified" | "rejected" | null;
      })[]
    >(
      `SELECT b.status, p.status AS payment_status
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ? AND b.user_id = ?
       FOR UPDATE`,
      [bookingId, userId],
    );

    const booking = rows[0];

    if (!booking) {
      await connection.rollback();
      return { type: "not_found" };
    }

    if (booking.status === "cancelled") {
      await connection.commit();
      return { type: "cancelled" };
    }

    if (booking.status !== "pending" || booking.payment_status === "verified") {
      await connection.rollback();
      return { type: "not_cancellable" };
    }

    await connection.execute(
      `UPDATE bookings
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = ?`,
      [bookingId],
    );

    // Jaga-jaga bila tiket sudah terlanjur terbit.
    await connection.execute(
      `UPDATE tickets
       SET status = 'cancelled'
       WHERE booking_id = ? AND status = 'active'`,
      [bookingId],
    );

    await connection.commit();

    return { type: "cancelled" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export type UpdatePaymentMethodResult =
  | { type: "not_found" }
  | { type: "booking_cancelled" }
  | { type: "already_verified" }
  | { type: "updated"; booking: UserBookingRow };

// Menyimpan pilihan metode bayar tanpa mengunggah bukti (QRIS/tunai).
export async function updateUserPaymentMethod(
  userId: number,
  bookingId: number,
  paymentMethod: string,
): Promise<UpdatePaymentMethodResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<
      (RowDataPacket & {
        booking_status: BookingStatus;
        payment_id: number | null;
        payment_status: "pending" | "verified" | "rejected" | null;
      })[]
    >(
      `SELECT
         b.status AS booking_status,
         p.id AS payment_id,
         p.status AS payment_status
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ? AND b.user_id = ?
       FOR UPDATE`,
      [bookingId, userId],
    );

    const booking = rows[0];

    if (!booking) {
      await connection.rollback();
      return { type: "not_found" };
    }

    if (booking.booking_status === "cancelled") {
      await connection.rollback();
      return { type: "booking_cancelled" };
    }

    if (booking.payment_status === "verified") {
      await connection.rollback();
      return { type: "already_verified" };
    }

    if (booking.payment_id === null) {
      await connection.execute(
        `INSERT INTO payments (booking_id, payment_method, amount, status)
         SELECT id, ?, total_amount, 'pending' FROM bookings WHERE id = ?`,
        [paymentMethod, bookingId],
      );
    } else {
      await connection.execute(
        `UPDATE payments
         SET payment_method = ?, updated_at = NOW()
         WHERE id = ?`,
        [paymentMethod, booking.payment_id],
      );
    }

    await connection.commit();

    const [updatedRows] = await connection.execute<UserBookingRow[]>(
      `SELECT ${USER_BOOKING_COLUMNS}
       ${USER_BOOKING_JOINS}
       WHERE b.id = ?
       LIMIT 1`,
      [bookingId],
    );

    return { type: "updated", booking: updatedRows[0]! };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export type AttachPaymentProofResult =
  | { type: "not_found" }
  | { type: "booking_cancelled" }
  | { type: "already_verified" }
  | { type: "updated"; booking: UserBookingRow };

// Menyimpan bukti transfer. Bukti boleh diganti selama belum diverifikasi
// admin, termasuk saat pembayaran sebelumnya ditolak (status kembali pending).
export async function attachPaymentProof(
  userId: number,
  bookingId: number,
  proofPath: string,
  paymentMethod: string,
): Promise<AttachPaymentProofResult> {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<
      (RowDataPacket & {
        booking_status: BookingStatus;
        total_amount: string;
        payment_id: number | null;
        payment_status: "pending" | "verified" | "rejected" | null;
      })[]
    >(
      `SELECT
         b.status AS booking_status,
         b.total_amount,
         p.id AS payment_id,
         p.status AS payment_status
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ? AND b.user_id = ?
       FOR UPDATE`,
      [bookingId, userId],
    );

    const booking = rows[0];

    if (!booking) {
      await connection.rollback();
      return { type: "not_found" };
    }

    if (booking.booking_status === "cancelled") {
      await connection.rollback();
      return { type: "booking_cancelled" };
    }

    if (booking.payment_status === "verified") {
      await connection.rollback();
      return { type: "already_verified" };
    }

    if (booking.payment_id !== null) {
      await connection.execute(
        `UPDATE payments
         SET proof_path = ?,
             payment_method = ?,
             amount = ?,
             status = 'pending',
             verified_by = NULL,
             verified_at = NULL,
             rejection_reason = NULL,
             updated_at = NOW()
         WHERE id = ?`,
        [proofPath, paymentMethod, booking.total_amount, booking.payment_id],
      );
    } else {
      await connection.execute(
        `INSERT INTO payments
         (booking_id, payment_method, amount, proof_path, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [bookingId, paymentMethod, booking.total_amount, proofPath],
      );
    }

    await connection.commit();

    const [updatedRows] = await connection.execute<UserBookingRow[]>(
      `SELECT ${USER_BOOKING_COLUMNS}
       ${USER_BOOKING_JOINS}
       WHERE b.id = ?
       LIMIT 1`,
      [bookingId],
    );

    return { type: "updated", booking: updatedRows[0]! };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
