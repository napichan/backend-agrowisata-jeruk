import rateLimit from "express-rate-limit";

/**
 * Batas umum untuk seluruh endpoint /api.
 * Tujuan: meredam scraping/brute force ringan tanpa mengganggu pemakaian wajar.
 * Catatan: penyimpanan masih in-memory (satu proses). Kalau backend dijalankan
 * lebih dari satu instance, ganti store-nya ke Redis agar batasnya berlaku global.
 */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 menit
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Terlalu banyak permintaan. Coba lagi dalam satu menit.",
  },
});

/**
 * Login & registrasi: batasi percobaan per IP untuk mencegah brute force.
 * Percobaan yang berhasil tidak dihitung (skipSuccessfulRequests).
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Terlalu banyak percobaan login. Coba lagi dalam 15 menit.",
  },
});

/**
 * Permintaan / pengiriman ulang OTP email: batasi ketat agar tidak dipakai spam email.
 */
export const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Terlalu banyak permintaan kode OTP. Coba lagi dalam 15 menit.",
  },
});

/**
 * Unggah bukti pembayaran (multipart): lebih ketat karena menyentuh disk.
 */
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 jam
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Terlalu banyak unggahan. Coba lagi nanti.",
  },
});
