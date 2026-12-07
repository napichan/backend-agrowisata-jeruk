
import "dotenv/config";
import mysql from "mysql2/promise";
import { PrismaClient } from "@prisma/client";

// Koneksi MySQL menggunakan mysql2
export const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "agro_wisata_jeruk",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Koneksi database menggunakan Prisma
export const prisma = new PrismaClient();
