import type { RowDataPacket } from "mysql2";

import { db, prisma } from "../config/database.js";

export type DashboardData = {
  totalUsers: number;
  totalPackages: number;
  totalBookings: number;
  bookings: {
    pending: number;
    confirmed: number;
    cancelled: number;
  };
  totalPayments: number;
  payments: {
    pending: number;
    verified: number;
    rejected: number;
  };
  verifiedRevenue: string;
  revenueThisMonth: string;
  pendingPaymentAmount: string;
  oldestPendingPaymentAt: Date | string | null;
  todayVisits: number;
  upcomingVisits: number;
  activeTickets: number;
  todayScans: number;
  pendingQueue: RowDataPacket[];
  recentTransactions: RowDataPacket[];
  dailyRevenue: RowDataPacket[];
  monthlyRevenue: RowDataPacket[];
};

type VisitSummaryRow = RowDataPacket & {
  today_visits: number | string;
  upcoming_visits: number | string;
};

type CountRow = RowDataPacket & {
  total: number | string;
};

export async function getDashboardData(): Promise<DashboardData> {
  const [
    totalUsers,
    totalPackages,
    totalBookings,
    pendingBookings,
    confirmedBookings,
    cancelledBookings,
    totalPayments,
    pendingPayments,
    verifiedPayments,
    rejectedPayments,
    verifiedRevenue,
    pendingPaymentAmount,
    activeTickets,
  ] = await Promise.all([
    prisma.users.count({
      where: { role: "user" },
    }),
    prisma.packages.count(),
    prisma.bookings.count(),
    prisma.bookings.count({
      where: { status: "pending" },
    }),
    prisma.bookings.count({
      where: { status: "confirmed" },
    }),
    prisma.bookings.count({
      where: { status: "cancelled" },
    }),
    prisma.payments.count(),
    prisma.payments.count({
      where: { status: "pending" },
    }),
    prisma.payments.count({
      where: { status: "verified" },
    }),
    prisma.payments.count({
      where: { status: "rejected" },
    }),
    prisma.payments.aggregate({
      where: { status: "verified" },
      _sum: { amount: true },
    }),
    prisma.payments.aggregate({
      where: { status: "pending" },
      _sum: { amount: true },
      _min: { created_at: true },
    }),
    prisma.tickets.count({
      where: { status: "active" },
    }),
  ]);

  // Kunjungan terkonfirmasi hari ini dan 7 hari ke depan.
  const [visitRows] = await db.execute<VisitSummaryRow[]>(
    `SELECT
       COALESCE(SUM(b.visit_date = CURDATE()), 0) AS today_visits,
       COALESCE(
         SUM(
           b.visit_date BETWEEN DATE_ADD(CURDATE(), INTERVAL 1 DAY)
                            AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)
         ),
         0
       ) AS upcoming_visits
     FROM bookings b
     WHERE b.status = 'confirmed'`,
  );
  const visits = visitRows[0];

  // Pembayaran terverifikasi bulan berjalan.
  const [revenueRows] = await db.execute<CountRow[]>(
    `SELECT COALESCE(SUM(p.amount), 0) AS total
     FROM payments p
     WHERE p.status = 'verified'
       AND p.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
  );

  // Jumlah scan tiket hari ini (termasuk scan gagal, untuk audit).
  const [scanRows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM ticket_scans s
     WHERE s.scanned_at >= CURDATE()
       AND s.scanned_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)`,
  );

  // Antrean verifikasi: yang paling lama menunggu ditampilkan lebih dulu.
  const [pendingQueue] = await db.execute<RowDataPacket[]>(
    `SELECT
       p.id,
       p.amount,
       p.proof_path,
       p.created_at,
       b.booking_code,
       b.package_name,
       b.visit_date,
       u.name AS customer_name
     FROM payments p
     INNER JOIN bookings b ON b.id = p.booking_id
     INNER JOIN users u ON u.id = b.user_id
     WHERE p.status = 'pending'
     ORDER BY p.created_at ASC, p.id ASC
     LIMIT 5`,
  );

  const [recentTransactions] = await db.execute<RowDataPacket[]>(
    `SELECT
       b.booking_code,
       b.package_name,
       b.visit_date,
       b.total_amount,
       b.status AS booking_status,
       p.status AS payment_status,
       u.name AS customer_name
     FROM bookings b
     LEFT JOIN payments p ON p.booking_id = b.id
     INNER JOIN users u ON u.id = b.user_id
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT 5`,
  );

  // Pendapatan harian 30 hari terakhir (hanya hari yang ada pemasukan).
  const [dailyRevenue] = await db.execute<RowDataPacket[]>(
    `SELECT
       DATE_FORMAT(p.created_at, '%Y-%m-%d') AS day,
       COALESCE(SUM(p.amount), 0) AS total
     FROM payments p
     WHERE p.status = 'verified'
       AND p.created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
     GROUP BY day
     ORDER BY day`,
  );

  const [monthlyRevenue] = await db.execute<RowDataPacket[]>(
    `SELECT
       DATE_FORMAT(p.created_at, '%Y-%m') AS month,
       COALESCE(SUM(p.amount), 0) AS total
     FROM payments p
     WHERE p.status = 'verified'
       AND p.created_at >= DATE_SUB(
         DATE_FORMAT(CURDATE(), '%Y-%m-01'),
         INTERVAL 5 MONTH
       )
     GROUP BY month
     ORDER BY month`,
  );

  return {
    totalUsers,
    totalPackages,
    totalBookings,
    bookings: {
      pending: pendingBookings,
      confirmed: confirmedBookings,
      cancelled: cancelledBookings,
    },
    totalPayments,
    payments: {
      pending: pendingPayments,
      verified: verifiedPayments,
      rejected: rejectedPayments,
    },
    verifiedRevenue: verifiedRevenue._sum.amount?.toString() ?? "0",
    revenueThisMonth: revenueRows[0]?.total?.toString() ?? "0",
    pendingPaymentAmount: pendingPaymentAmount._sum.amount?.toString() ?? "0",
    oldestPendingPaymentAt: pendingPaymentAmount._min.created_at ?? null,
    todayVisits: Number(visits?.today_visits ?? 0),
    upcomingVisits: Number(visits?.upcoming_visits ?? 0),
    activeTickets,
    todayScans: Number(scanRows[0]?.total ?? 0),
    pendingQueue,
    recentTransactions,
    dailyRevenue,
    monthlyRevenue,
  };
}

// Riwayat aktivitas login admin terakhir.
export async function getLoginActivity(): Promise<RowDataPacket[]> {
  const [sessions] = await db.execute<RowDataPacket[]>(
    `SELECT
       s.created_at,
       u.email
     FROM admin_sessions s
     INNER JOIN users u ON u.id = s.user_id
     ORDER BY s.created_at DESC, s.id DESC
     LIMIT 5`,
  );

  return sessions;
}
