# Backend Agro Wisata Petik Jeruk

REST API backend untuk sistem **Agro Wisata Petik Jeruk Selorejo** (Web Dashboard Admin & Aplikasi Mobile Flutter), dibangun dengan Express 5, TypeScript, MySQL (`mysql2`), dan Prisma.

## Struktur Project

```text
.
├── prisma/                  # Schema dan migrasi database Prisma
├── scripts/                 # Alat operasional server (reset password admin)
├── src/
│   ├── config/              # Konfigurasi app, auth/JWT, dan koneksi database
│   ├── controllers/         # Handler HTTP per domain fitur
│   ├── middlewares/         # Auth, rate limit, upload bukti bayar, error handler
│   ├── models/              # Query & akses data MySQL/Prisma
│   ├── routes/              # Definisi & registrasi endpoint API (index.ts)
│   ├── scripts/             # Script seeding data & pengecekan koneksi DB
│   ├── services/            # Integrasi layanan eksternal (Gemini AI)
│   ├── app.ts               # Konfigurasi Express app & middleware global
│   └── server.ts            # Entry point server HTTP
├── uploads/                 # Penyimpanan bukti transfer (privat, tidak di-commit)
├── .env.example             # Contoh konfigurasi environment
├── prisma.config.ts         # Konfigurasi Prisma CLI
└── tsconfig.json            # Konfigurasi TypeScript
```

## Prasyarat

- Node.js 20+
- MySQL 8+

## Instalasi & Menjalankan Project

1. Install dependencies:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env` lalu lengkapi nilainya (pastikan `JWT_SECRET` dan `TICKET_QR_SECRET` minimal 32 karakter):
   ```bash
   cp .env.example .env
   ```
3. Generate Prisma Client dan jalankan migrasi:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   ```
4. (Opsional) Siapkan data awal:
   ```bash
   npm run seed:admin
   npm run seed:packages
   npm run seed:chatbot
   ```
5. Jalankan server development:
   ```bash
   npm run dev
   ```

## Daftar Script NPM

| Script | Keterangan |
| --- | --- |
| `npm run dev` | Jalankan server mode development (`tsx watch`) |
| `npm run build` | Kompilasi TypeScript ke folder `dist/` |
| `npm start` | Jalankan hasil build produksi (`dist/server.js`) |
| `npm run typecheck` | Pemeriksaan tipe TypeScript tanpa menghasilkan file |
| `npm run clean` | Hapus folder output `dist/` |
| `npm run seed:admin` | Buat/perbarui akun admin dari `.env` |
| `npm run seed:packages` | Seed daftar paket wisata default |
| `npm run seed:chatbot` | Seed prompt, aturan topik, dan knowledge base chatbot |
| `npm run check:db` | Uji koneksi database Prisma |
| `npm run reset-admin` | Reset password admin secara interaktif via terminal |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:migrate` | Terapkan migrasi database (`prisma migrate deploy`) |

## Ringkasan Endpoint API

- **Health**: `GET /`, `GET /api`, `GET /api/db-test`
- **Publik**: `GET /api/packages`
- **Chatbot**: `GET /api/chatbot/welcome`, `POST /api/chatbot/messages`
- **User (Mobile)**:
  - Auth & profil: `/api/user/*` (`register`, `login`, `me`, `logout`)
  - Pemesanan: `/api/user/bookings/*`
  - Tiket: `/api/user/tickets/*`
- **Admin (Web Dashboard)**:
  - Auth: `/api/admin/login`, `/api/admin/me`, `/api/admin/logout`
  - Dashboard: `/api/admin/dashboard`, `/api/admin/login-activity`
  - Pembayaran: `/api/admin/payments/*`
  - Laporan: `/api/admin/reports`
  - Pengguna: `/api/admin/users/*`
  - Produk/Paket: `/api/admin/products/*`
  - Pemesanan: `/api/admin/bookings/*`
  - Tiket & Scan QR: `/api/admin/tickets/*`
