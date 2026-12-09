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

function resolveDbConfig(): ResolvedDbConfig {
  const rawUrl =
    process.env.DATABASE_URL?.trim() || process.env.MYSQL_URL?.trim() || "";

  let parsedUrl: URL | null = null;
  if (rawUrl) {
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      parsedUrl = null;
    }
  }

  const host =
    process.env.DB_HOST?.trim() ||
    process.env.MYSQLHOST?.trim() ||
    parsedUrl?.hostname ||
    "localhost";

  const port = Number(
    process.env.DB_PORT ||
      process.env.MYSQLPORT ||
      parsedUrl?.port ||
      3306,
  );

  const user =
    process.env.DB_USER?.trim() ||
    process.env.MYSQLUSER?.trim() ||
    (parsedUrl?.username ? decodeURIComponent(parsedUrl.username) : "") ||
    "root";

  const password =
    process.env.DB_PASSWORD ??
    process.env.MYSQLPASSWORD ??
    (parsedUrl?.password ? decodeURIComponent(parsedUrl.password) : "");

  const database =
    process.env.DB_NAME?.trim() ||
    process.env.MYSQLDATABASE?.trim() ||
    parsedUrl?.pathname.replace(/^\//, "") ||
    "agro_wisata_jeruk";

  const encodedUser = encodeURIComponent(user);
  const encodedPass = password ? `:${encodeURIComponent(password)}` : ":";
  const url =
    rawUrl || `mysql://${encodedUser}${encodedPass}@${host}:${port}/${database}`;

  return { host, port, user, password, database, url };
}

const resolvedDb = resolveDbConfig();

// Sinkronkan DATABASE_URL agar PrismaClient otomatis berjalan di Railway
// meski user hanya menghubungkan variabel MYSQL_URL / MYSQLHOST bawaan Railway.
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = resolvedDb.url;
}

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
