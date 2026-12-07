import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "../config/database.js";

export type ProductStatus = "active" | "inactive";

export type ProductRow = RowDataPacket & {
  id: number;
  name: string;
  description: string | null;
  price: string;
  status: ProductStatus;
  created_at: Date;
  updated_at: Date;
  booking_count: number;
};

type CountRow = RowDataPacket & {
  total: number;
};

export type ProductInput = {
  name: string;
  description: string | null;
  price: number;
  status: ProductStatus;
};

const PRODUCT_COLUMNS = `
  p.id,
  p.name,
  p.description,
  p.price,
  p.status,
  p.created_at,
  p.updated_at,
  (SELECT COUNT(*) FROM bookings b WHERE b.package_id = p.id) AS booking_count
`;

// Semua paket (aktif maupun nonaktif) untuk halaman admin.
export async function listProducts(): Promise<ProductRow[]> {
  const [rows] = await db.execute<ProductRow[]>(
    `SELECT ${PRODUCT_COLUMNS}
     FROM packages p
     ORDER BY p.id ASC`,
  );

  return rows;
}

export async function findProductById(
  productId: number,
): Promise<ProductRow | undefined> {
  const [rows] = await db.execute<ProductRow[]>(
    `SELECT ${PRODUCT_COLUMNS}
     FROM packages p
     WHERE p.id = ?
     LIMIT 1`,
    [productId],
  );

  return rows[0];
}

export async function countBookingsForPackage(
  productId: number,
): Promise<number> {
  const [rows] = await db.execute<CountRow[]>(
    `SELECT COUNT(*) AS total
     FROM bookings
     WHERE package_id = ?`,
    [productId],
  );

  return Number(rows[0]?.total ?? 0);
}

export async function createProduct(
  input: ProductInput,
): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `INSERT INTO packages (name, description, price, status)
     VALUES (?, ?, ?, ?)`,
    [input.name, input.description, input.price, input.status],
  );

  return result.insertId;
}

export async function updateProduct(
  productId: number,
  input: ProductInput,
): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `UPDATE packages
     SET name = ?,
         description = ?,
         price = ?,
         status = ?,
         updated_at = NOW()
     WHERE id = ?`,
    [input.name, input.description, input.price, input.status, productId],
  );

  return result.affectedRows;
}

export async function deleteProduct(productId: number): Promise<number> {
  const [result] = await db.execute<ResultSetHeader>(
    `DELETE FROM packages
     WHERE id = ?`,
    [productId],
  );

  return result.affectedRows;
}
