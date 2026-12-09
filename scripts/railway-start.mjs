import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";

function isLocalUrl(urlStr) {
  if (!urlStr) return true;
  try {
    const u = new URL(urlStr);
    return (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "::1"
    );
  } catch {
    return true;
  }
}

function isLocalHost(host) {
  const h = (host || "").trim().toLowerCase();
  return !h || h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function pickUrl(...candidates) {
  const onRailway = Boolean(
    process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
  );
  for (const raw of candidates) {
    const val = raw?.trim();
    if (!val) continue;
    if (onRailway && isLocalUrl(val)) continue;
    return val;
  }
  return "";
}

function ensureDatabaseUrl() {
  const onRailway = Boolean(
    process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
  );

  const direct = pickUrl(
    process.env.MYSQL_URL,
    process.env.DATABASE_URL,
    process.env.MYSQL_PUBLIC_URL,
  );
  if (direct) {
    process.env.DATABASE_URL = direct;
    return direct;
  }

  const candidateHosts = [
    process.env.MYSQLHOST,
    process.env.DB_HOST,
    onRailway ? "mysql.railway.internal" : "localhost",
  ];
  const host =
    candidateHosts
      .map((h) => h?.trim())
      .find((h) => h && (!onRailway || !isLocalHost(h))) || "localhost";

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
