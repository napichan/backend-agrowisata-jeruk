import type { Request, Response } from "express";

import { getDashboardData, getLoginActivity } from "../models/dashboard.model.js";

// Statistik dashboard admin
export async function getDashboard(_req: Request, res: Response) {
  try {
    const data = await getDashboardData();

    return res.json({
      message: "Statistik dashboard berhasil diambil.",
      data,
    });
  } catch (error) {
    console.error("Gagal mengambil statistik dashboard:", error);

    return res.status(500).json({
      message: "Gagal mengambil statistik dashboard.",
    });
  }
}

// Riwayat aktivitas login admin
export async function getLoginActivityList(_req: Request, res: Response) {
  try {
    const data = await getLoginActivity();

    return res.json({
      message: "Riwayat aktivitas login berhasil diambil.",
      data,
    });
  } catch (error) {
    console.error("Gagal mengambil aktivitas login:", error);

    return res.status(500).json({
      message: "Gagal mengambil aktivitas login.",
    });
  }
}
