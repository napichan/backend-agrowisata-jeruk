import "dotenv/config";

export const PORT = Number(process.env.PORT || 5000);
export const HOST = process.env.HOST?.trim() || "0.0.0.0";

function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function parseOriginList(...rawValues: Array<string | undefined>): string[] {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]);

  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const normalized = normalizeOrigin(part);
      if (normalized) {
        origins.add(normalized);
      }
    }
  }

  return Array.from(origins);
}

// Origin frontend yang diizinkan (mendukung multi-domain dipisah koma, mis. Vercel + Flutter Web).
export const ALLOWED_ORIGINS = parseOriginList(
  process.env.FRONTEND_URL,
  process.env.CORS_ORIGINS,
);

// Flutter Web memakai port acak setiap `flutter run -d chrome`, jadi saat
// development (atau bila ALLOW_LOCALHOST_CORS=true) izinkan seluruh origin loopback.
const LOOPBACK_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function isOriginAllowed(origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (ALLOWED_ORIGINS.includes(normalized)) return true;
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_LOCALHOST_CORS === "true"
  ) {
    return LOOPBACK_ORIGIN.test(normalized);
  }
  return false;
}
