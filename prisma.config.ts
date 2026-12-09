// Konfigurasi Prisma CLI (schema, migrations, dan datasource).
import "dotenv/config";
import { defineConfig } from "prisma/config";

function resolvePrismaDatabaseUrl(): string {
  const directUrl =
    process.env.DATABASE_URL?.trim() || process.env.MYSQL_URL?.trim();
  if (directUrl) {
    return directUrl;
  }

  const host =
    process.env.DB_HOST?.trim() || process.env.MYSQLHOST?.trim() || "localhost";
  const port = process.env.DB_PORT || process.env.MYSQLPORT || "3306";
  const user = encodeURIComponent(
    process.env.DB_USER?.trim() || process.env.MYSQLUSER?.trim() || "root",
  );
  const rawPass = process.env.DB_PASSWORD ?? process.env.MYSQLPASSWORD ?? "";
  const pass = rawPass ? `:${encodeURIComponent(rawPass)}` : ":";
  const dbName =
    process.env.DB_NAME?.trim() ||
    process.env.MYSQLDATABASE?.trim() ||
    "agro_wisata_jeruk";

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
