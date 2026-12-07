import type { RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type AdminReportTransaction = RowDataPacket & {
  payment_id: number;
  booking_code: string;
  customer_name: string;
  customer_email: string;
  package_name: string;
  visit_date: Date;
  visitor_count: number;
  payment_method: string;
  amount: number;
  payment_status: "pending" | "verified" | "rejected";
  rejection_reason: string | null;
  payment_created_at: Date;
};

export type ReportData = {
  period: {
    from: string | null;
    to: string | null;
  };
  summary: {
    bookings: RowDataPacket | undefined;
    payments: RowDataPacket | undefined;
  };
  totalTransactions: number;
  transactions: AdminReportTransaction[];
};

// Laporan booking & pembayaran, opsional dibatasi rentang tanggal.
export async function getReport(
  from?: string,
  to?: string,
): Promise<ReportData> {
  const paymentConditions: string[] = [];
  const bookingConditions: string[] = [];
  const paymentParams: string[] = [];
  const bookingParams: string[] = [];

  if (from) {
    paymentConditions.push("p.created_at >= ?");
    paymentParams.push(`${from} 00:00:00`);

    bookingConditions.push("b.created_at >= ?");
    bookingParams.push(`${from} 00:00:00`);
  }

  if (to) {
    paymentConditions.push("p.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    paymentParams.push(`${to} 00:00:00`);

    bookingConditions.push("b.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    bookingParams.push(`${to} 00:00:00`);
  }

  const paymentWhere = paymentConditions.length
    ? `WHERE ${paymentConditions.join(" AND ")}`
    : "";

  const bookingWhere = bookingConditions.length
    ? `WHERE ${bookingConditions.join(" AND ")}`
    : "";

  const [paymentSummary] = await db.execute<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS total_payments,
       COALESCE(SUM(
         CASE WHEN p.status = 'pending' THEN 1 ELSE 0 END
       ), 0) AS pending_payments,
       COALESCE(SUM(
         CASE WHEN p.status = 'verified' THEN 1 ELSE 0 END
       ), 0) AS verified_payments,
       COALESCE(SUM(
         CASE WHEN p.status = 'rejected' THEN 1 ELSE 0 END
       ), 0) AS rejected_payments,
       COALESCE(SUM(
         CASE WHEN p.status = 'verified' THEN p.amount ELSE 0 END
       ), 0) AS verified_revenue
     FROM payments p
     ${paymentWhere}`,
    paymentParams,
  );

  const [bookingSummary] = await db.execute<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS total_bookings,
       COALESCE(SUM(
         CASE WHEN b.status = 'confirmed' THEN 1 ELSE 0 END
       ), 0) AS confirmed_bookings,
       COALESCE(SUM(
         CASE WHEN b.status = 'pending' THEN 1 ELSE 0 END
       ), 0) AS pending_bookings,
       COALESCE(SUM(
         CASE WHEN b.status = 'cancelled' THEN 1 ELSE 0 END
       ), 0) AS cancelled_bookings,
       COALESCE(SUM(b.visitor_count), 0) AS total_visitors
     FROM bookings b
     ${bookingWhere}`,
    bookingParams,
  );

  const [transactions] = await db.execute<AdminReportTransaction[]>(
    `SELECT
       p.id AS payment_id,
       b.booking_code,
       u.name AS customer_name,
       u.email AS customer_email,
       b.package_name,
       b.visit_date,
       b.visitor_count,
       p.payment_method,
       p.amount,
       p.status AS payment_status,
       p.rejection_reason,
       p.created_at AS payment_created_at
     FROM payments p
     INNER JOIN bookings b ON b.id = p.booking_id
     INNER JOIN users u ON u.id = b.user_id
     ${paymentWhere}
     ORDER BY p.created_at DESC`,
    paymentParams,
  );

  return {
    period: {
      from: from ?? null,
      to: to ?? null,
    },
    summary: {
      bookings: bookingSummary[0],
      payments: paymentSummary[0],
    },
    totalTransactions: transactions.length,
    transactions,
  };
}
