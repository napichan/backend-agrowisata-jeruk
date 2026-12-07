import type { Request, Response } from "express";

import { getReport } from "../models/report.model.js";

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

// GET: Laporan transaksi & ringkasan
export async function getReportHandler(req: Request, res: Response) {
  try {
    const from =
      typeof req.query.from === "string" ? req.query.from : undefined;

    const to = typeof req.query.to === "string" ? req.query.to : undefined;

    if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
      return res.status(400).json({
        message: "Format tanggal tidak valid. Gunakan YYYY-MM-DD.",
      });
    }

    if (from && to && from > to) {
      return res.status(400).json({
        message: "Tanggal awal tidak boleh melebihi tanggal akhir.",
      });
    }

    const report = await getReport(from, to);

    return res.json({
      message: "Laporan berhasil diambil.",
      period: report.period,
      summary: report.summary,
      total_transactions: report.totalTransactions,
      transactions: report.transactions,
    });
  } catch (error) {
    console.error("Gagal mengambil laporan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil laporan.",
    });
  }
}
