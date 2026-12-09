/**
 * Reset password akun admin langsung di database.
 *
 * Alat operasional server, bukan fitur aplikasi: tidak ada endpoint atau
 * halaman "lupa password" yang bisa diakses publik.
 *
 * Pemakaian:
 *   npm run reset-admin -- admin@agrojeruk.id
 *
 * Konfigurasi koneksi diambil dari .env (DB_HOST, DB_PORT, DB_USER,
 * DB_PASSWORD, DB_NAME) — sama seperti src/config/database.ts.
 */
require("dotenv").config();

const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");
const readline = require("node:readline");
const { stdin, stdout } = require("node:process");

const MIN_PASSWORD_LENGTH = 8;
const BCRYPT_ROUNDS = 12;

// Baca password tanpa menampilkan karakter di terminal.
function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      reject(new Error("Jalankan script ini di terminal interaktif."));
      return;
    }

    stdout.write(question);

    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const finish = (error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          // Ctrl+C
          finish(new Error("Dibatalkan."));
          return;
        }

        if (char === "\r" || char === "\n") {
          finish();
          return;
        }

        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }

        value += char;
      }
    };

    stdin.on("data", onData);
  });
}

function ask(question) {
  const rl = readline.createInterface({ input: stdin, output: stdout });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  const email = (process.argv[2] ?? (await ask("Email admin: ")))
    .trim()
    .toLowerCase();

  if (!email) {
    throw new Error("Email admin wajib diisi.");
  }

  const password = await askHidden("Password admin baru: ");
  const confirmation = await askHidden("Ulangi password baru: ");

  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }

  if (password !== confirmation) {
    throw new Error("Konfirmasi password tidak sama.");
  }

  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "agro_wisata_jeruk",
  });

  try {
    const [admins] = await conn.execute(
      "SELECT id, name FROM users WHERE email = ? AND role = 'admin' LIMIT 1",
      [email],
    );

    if (admins.length !== 1) {
      throw new Error(`Tidak ada akun admin dengan email ${email}.`);
    }

    const admin = admins[0];

    await conn.execute(
      "UPDATE users SET password = ?, updated_at = NOW() WHERE id = ?",
      [hash, admin.id],
    );

    // Token lama (mungkin bocor) langsung tidak berlaku; semua perangkat
    // harus login ulang dengan password baru.
    const [revoked] = await conn.execute(
      "DELETE FROM admin_sessions WHERE user_id = ?",
      [admin.id],
    );

    console.log(`Password admin ${email} (${admin.name}) berhasil diubah.`);
    console.log(`Sesi admin yang dicabut: ${revoked.affectedRows}.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Gagal:", err.message);
  process.exitCode = 1;
});
