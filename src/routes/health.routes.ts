
import { Router } from "express";
import { db } from "../db.js";

const router = Router();

// Cek backend
router.get("/", (_req, res) => {
  res.json({
    message: "Backend Agro Wisata Petik Jeruk berhasil berjalan!",
  });
});

// Cek koneksi MySQL
router.get("/db-test", async (_req, res) => {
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
});

export default router;
