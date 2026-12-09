import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";

function ensureDatabaseUrl() {
  const direct =
    process.env.DATABASE_URL?.trim() || process.env.MYSQL_URL?.trim();
  if (direct) {
    process.env.DATABASE_URL = direct;
    return direct;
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

  const built = `mysql://${user}${pass}@${host}:${port}/${dbName}`;
  process.env.DATABASE_URL = built;
  return built;
}

function runCommand(command, args, { required = true } = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });

  if (result.status !== 0 && required) {
    process.exit(result.status ?? 1);
  }
  return result.status === 0;
}

async function hasExistingAdmin(dbUrl) {
  let conn;
  try {
    conn = await mysql.createConnection(dbUrl);
    const [rows] = await conn.execute(
      "SELECT id FROM users WHERE role = 'admin' LIMIT 1",
    );
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
}

const dbUrl = ensureDatabaseUrl();

if (process.env.SKIP_MIGRATE_ON_BOOT !== "true") {
  console.log("[railway-start] Menjalankan prisma migrate deploy...");
  runCommand("npx", ["prisma", "migrate", "deploy"], { required: true });
}

if (process.env.SKIP_AUTO_SEED !== "true") {
  console.log("[railway-start] Memastikan data paket & chatbot siap...");
  runCommand(process.execPath, ["dist/scripts/seed-packages.js"], {
    required: false,
  });
  runCommand(process.execPath, ["dist/scripts/seed-chatbot.js"], {
    required: false,
  });

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    process.env.ADMIN_NAME ||= "Admin Agro Wisata";
    const adminExists = await hasExistingAdmin(dbUrl);
    if (!adminExists || process.env.FORCE_SEED_ADMIN === "true") {
      console.log("[railway-start] Menyiapkan akun admin awal...");
      runCommand(process.execPath, ["dist/scripts/seed-admin.js"], {
        required: false,
      });
    }
  }
}

console.log("[railway-start] Menjalankan server utama...");
await import("../dist/server.js");
