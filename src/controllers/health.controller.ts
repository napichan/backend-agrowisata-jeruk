import type { Request, Response } from "express";

import { db } from "../config/database.js";

// Cek backend
export function checkHealth(_req: Request, res: Response) {
  res.json({
    message: "Backend Agro Wisata Petik Jeruk berhasil berjalan!",
  });
}

// Cek koneksi MySQL
export async function checkDatabase(_req: Request, res: Response) {
  try {
    const [rows] = await db.query("SELECT 1 AS connected");

    return res.json({
      message: "Koneksi MySQL berhasil!",
      data: rows,
    });
  } catch (error) {
    console.error("Koneksi MySQL gagal:", error);

    return res.status(500).json({
      message: "Koneksi MySQL gagal",
    });
  }
}
