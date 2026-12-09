import "dotenv/config";
import mysql from "mysql2/promise";
import { PrismaClient } from "@prisma/client";

type ResolvedDbConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  url: string;
};

function isLocal(urlOrHost: string): boolean {
  const v = urlOrHost.trim().toLowerCase();
  if (!v) return true;
  if (v === "localhost" || v === "127.0.0.1" || v === "::1") return true;
  try {
    const u = new URL(urlOrHost);
    return (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function resolveDbConfig(): ResolvedDbConfig {
  const onRailway = Boolean(
    process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
  );

  const rawUrl =
    [
      process.env.MYSQL_URL,
      process.env.DATABASE_URL,
      process.env.MYSQL_PUBLIC_URL,
    ]
      .map((u) => u?.trim())
      .find((u) => u && (!onRailway || !isLocal(u))) || "";

  let parsedUrl: URL | null = null;
  if (rawUrl) {
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      parsedUrl = null;
    }
  }

  const host =
    parsedUrl?.hostname ||
    [process.env.MYSQLHOST, process.env.DB_HOST]
      .map((h) => h?.trim())
      .find((h) => h && (!onRailway || !isLocal(h))) ||
    (onRailway ? "mysql.railway.internal" : "localhost");

  const port = Number(
    parsedUrl?.port ||
      process.env.MYSQLPORT ||
      process.env.DB_PORT ||
      3306,
  );

  const user =
    (parsedUrl?.username ? decodeURIComponent(parsedUrl.username) : "") ||
    process.env.MYSQLUSER?.trim() ||
    process.env.DB_USER?.trim() ||
    "root";

  const password =
    (parsedUrl?.password ? decodeURIComponent(parsedUrl.password) : undefined) ??
    process.env.MYSQLPASSWORD ??
    process.env.MYSQL_ROOT_PASSWORD ??
    process.env.DB_PASSWORD ??
    "";

  const database =
    parsedUrl?.pathname.replace(/^\//, "") ||
    process.env.MYSQLDATABASE?.trim() ||
    process.env.MYSQL_DATABASE?.trim() ||
    process.env.DB_NAME?.trim() ||
    (onRailway ? "railway" : "agro_wisata_jeruk");

  const encodedUser = encodeURIComponent(user);
  const encodedPass = password ? `:${encodeURIComponent(password)}` : ":";
  const url =
    rawUrl || `mysql://${encodedUser}${encodedPass}@${host}:${port}/${database}`;

  return { host, port, user, password, database, url };
}

const resolvedDb = resolveDbConfig();

// Sinkronkan DATABASE_URL agar PrismaClient otomatis memakai URL Railway yang valid
// (meski ada sisa variabel DATABASE_URL=localhost dari copy-paste .env lokal).
process.env.DATABASE_URL = resolvedDb.url;

// Koneksi MySQL menggunakan mysql2
export const db = mysql.createPool({
  host: resolvedDb.host,
  port: resolvedDb.port,
  user: resolvedDb.user,
  password: resolvedDb.password,
  database: resolvedDb.database,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_LIMIT || 10),
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10_000,
});

// Koneksi database menggunakan Prisma
export const prisma = new PrismaClient();
