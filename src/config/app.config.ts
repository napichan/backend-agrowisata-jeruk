import "dotenv/config";

export const PORT = Number(process.env.PORT || 5000);

// Origin frontend yang diizinkan (beda folder/port saat development).
export const ALLOWED_ORIGINS = [
  process.env.FRONTEND_URL ?? "http://localhost:3000",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

// Flutter Web memakai port acak setiap `flutter run -d chrome`, jadi saat
// development izinkan seluruh origin loopback. Di produksi tetap pakai daftar
// ALLOWED_ORIGINS saja.
const LOOPBACK_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function isOriginAllowed(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return process.env.NODE_ENV !== "production" && LOOPBACK_ORIGIN.test(origin);
}
