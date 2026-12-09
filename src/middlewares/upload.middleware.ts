import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response, NextFunction } from "express";
import multer from "multer";

// Folder bukti transfer dari aplikasi mobile.
// Tidak disajikan publik; hanya bisa diambil admin lewat endpoint ber-token
// GET /api/admin/payments/:id/proof.
export const PAYMENT_PROOF_DIR = path.resolve("uploads", "payments");

fs.mkdirSync(PAYMENT_PROOF_DIR, { recursive: true });

const ALLOWED_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, PAYMENT_PROOF_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME[file.mimetype] ?? path.extname(file.originalname);
    const unique = randomBytes(8).toString("hex");

    cb(null, `proof-${Date.now()}-${unique}${ext.toLowerCase()}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      cb(new Error("FORMAT_TIDAK_DIDUKUNG"));
      return;
    }

    cb(null, true);
  },
}).single("proof");

// Membungkus multer agar error-nya keluar sebagai respons JSON 400,
// bukan halaman error HTML bawaan Express.
export function uploadPaymentProof(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  upload(req, res, (error: unknown) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          message: "Ukuran bukti pembayaran maksimal 5 MB.",
        });
      }

      return res.status(400).json({
        message: "Berkas bukti pembayaran tidak valid.",
      });
    }

    if (error instanceof Error && error.message === "FORMAT_TIDAK_DIDUKUNG") {
      return res.status(400).json({
        message: "Format bukti harus JPG, PNG, WEBP, atau PDF.",
      });
    }

    console.error("Upload bukti pembayaran gagal:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengunggah bukti pembayaran.",
    });
  });
}
