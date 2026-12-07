import type { Request, Response } from "express";

import { listActivePackages } from "../models/package.model.js";

// GET: Katalog paket publik untuk halaman landing
export async function getPackages(_req: Request, res: Response) {
  try {
    const packages = await listActivePackages();

    return res.json({
      message: "Daftar paket berhasil diambil.",
      total: packages.length,
      data: packages.map((item) => ({
        ...item,
        price: item.price.toString(),
      })),
    });
  } catch (error) {
    console.error("Gagal mengambil daftar paket:", error);

    return res.status(500).json({
      message: "Gagal mengambil daftar paket.",
    });
  }
}
