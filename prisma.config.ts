// Konfigurasi Prisma CLI (schema, migrations, dan datasource).
import "dotenv/config";
import { defineConfig } from "prisma/config";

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

function resolvePrismaDatabaseUrl(): string {
  const onRailway = Boolean(
    process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
  );

  for (const candidate of [
    process.env.MYSQL_URL,
    process.env.DATABASE_URL,
    process.env.MYSQL_PUBLIC_URL,
  ]) {
    const trimmed = candidate?.trim();
    if (trimmed && (!onRailway || !isLocal(trimmed))) {
      return trimmed;
    }
  }

  const host =
    [process.env.MYSQLHOST, process.env.DB_HOST]
      .map((h) => h?.trim())
      .find((h) => h && (!onRailway || !isLocal(h))) ||
    (onRailway ? "mysql.railway.internal" : "localhost");

  const port = process.env.MYSQLPORT || process.env.DB_PORT || "3306";
  const user = encodeURIComponent(
    process.env.MYSQLUSER?.trim() || process.env.DB_USER?.trim() || "root",
  );
  const rawPass =
    process.env.MYSQLPASSWORD ??
    process.env.MYSQL_ROOT_PASSWORD ??
    process.env.DB_PASSWORD ??
    "";
  const pass = rawPass ? `:${encodeURIComponent(rawPass)}` : ":";
  const dbName =
    process.env.MYSQLDATABASE?.trim() ||
    process.env.MYSQL_DATABASE?.trim() ||
    process.env.DB_NAME?.trim() ||
    (onRailway ? "railway" : "agro_wisata_jeruk");

  return `mysql://${user}${pass}@${host}:${port}/${dbName}`;
}

const databaseUrl = resolvePrismaDatabaseUrl();
process.env.DATABASE_URL ||= databaseUrl;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: databaseUrl,
  },
});
