import cors from "cors";
import express from "express";
import helmet from "helmet";

import { isOriginAllowed } from "./config/app.config.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";
import { apiLimiter } from "./middlewares/rate-limit.middleware.js";
import { registerRoutes } from "./routes/index.js";

export const app = express();

// Percayai reverse proxy (Railway/Nginx/Cloudflare) di produksi agar IP rate-limiter akurat.
if (
  process.env.TRUST_PROXY === "true" ||
  process.env.NODE_ENV === "production" ||
  Boolean(process.env.RAILWAY_ENVIRONMENT)
) {
  app.set("trust proxy", 1);
}

// Jangan bocorkan teknologi server lewat header respons.
app.disable("x-powered-by");

// Header keamanan dasar (X-Content-Type-Options, X-Frame-Options, HSTS,
// Referrer-Policy, dll). CSP untuk API tidak berguna karena responsnya JSON,
// jadi CSP diserahkan ke frontend (next.config.ts).
app.use(
  helmet({
    contentSecurityPolicy: false,
    // Izinkan frontend beda domain (mis. Vercel -> Railway) memuat stream bukti pembayaran
    // yang sudah dilindungi autentikasi token & CORS.
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

// CORS — izinkan frontend yang berjalan di beda folder/port.
app.use(
  cors({
    origin: (origin, callback) => {
      // Izinkan request tanpa origin (Postman, curl, server-to-server).
      if (!origin) return callback(null, true);
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      // Tolak tanpa melempar error agar browser menerima respons CORS biasa,
      // bukan halaman 500 dari Express.
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Batasi ukuran body JSON agar satu request besar tidak menghabiskan memori.
app.use(express.json({ limit: "1mb" }));

// Rate limit seluruh endpoint API.
app.use("/api", apiLimiter);

// Daftarkan seluruh route API.
registerRoutes(app);

// Penanganan 404 & error terpusat.
app.use(notFoundHandler);
app.use(errorHandler);
