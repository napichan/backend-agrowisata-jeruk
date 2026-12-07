import type { Request, Response } from "express";

import type { ProductInput, ProductStatus } from "../models/product.model.js";
import {
  countBookingsForPackage,
  createProduct,
  deleteProduct,
  findProductById,
  listProducts,
  updateProduct,
} from "../models/product.model.js";

const STATUSES: ProductStatus[] = ["active", "inactive"];

type ParsedProduct =
  | { type: "invalid"; message: string }
  | { type: "valid"; input: ProductInput };

// Validasi body tambah/ubah produk.
function parseProductBody(body: unknown): ParsedProduct {
  const payload = (body ?? {}) as Record<string, unknown>;

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const rawDescription =
    typeof payload.description === "string" ? payload.description.trim() : "";
  const price = Number(payload.price);
  const status = String(payload.status ?? "active");

  if (!name || name.length > 100) {
    return {
      type: "invalid",
      message: "Nama paket wajib diisi, maksimal 100 karakter.",
    };
  }

  if (!Number.isFinite(price) || price <= 0 || price > 9999999999.99) {
    return { type: "invalid", message: "Harga paket tidak valid." };
  }

  if (!STATUSES.includes(status as ProductStatus)) {
    return { type: "invalid", message: "Status paket tidak valid." };
  }

  return {
    type: "valid",
    input: {
      name,
      description: rawDescription === "" ? null : rawDescription,
      price: Math.round(price * 100) / 100,
      status: status as ProductStatus,
    },
  };
}

function serializeProduct(row: Awaited<ReturnType<typeof listProducts>>[number]) {
  return {
    ...row,
    price: row.price.toString(),
    booking_count: Number(row.booking_count ?? 0),
  };
}

// GET: Semua paket untuk halaman admin
export async function getProducts(_req: Request, res: Response) {
  try {
    const products = await listProducts();

    return res.json({
      message: "Daftar produk berhasil diambil.",
      total: products.length,
      data: products.map(serializeProduct),
    });
  } catch (error) {
    console.error("Gagal mengambil daftar produk:", error);

    return res.status(500).json({
      message: "Gagal mengambil daftar produk.",
    });
  }
}

// GET: Detail satu paket
export async function getProductById(req: Request, res: Response) {
  const productId = Number(req.params.id);

  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: "ID produk tidak valid." });
  }

  try {
    const product = await findProductById(productId);

    if (!product) {
      return res.status(404).json({ message: "Produk tidak ditemukan." });
    }

    return res.json({
      message: "Detail produk berhasil diambil.",
      data: serializeProduct(product),
    });
  } catch (error) {
    console.error("Gagal mengambil detail produk:", error);

    return res.status(500).json({
      message: "Gagal mengambil detail produk.",
    });
  }
}

// POST: Tambah paket baru
export async function createProductHandler(req: Request, res: Response) {
  const parsed = parseProductBody(req.body);

  if (parsed.type === "invalid") {
    return res.status(400).json({ message: parsed.message });
  }

  try {
    const productId = await createProduct(parsed.input);
    const product = await findProductById(productId);

    return res.status(201).json({
      message: "Produk berhasil ditambahkan.",
      data: product ? serializeProduct(product) : null,
    });
  } catch (error) {
    console.error("Gagal menambah produk:", error);

    return res.status(500).json({
      message: "Gagal menambah produk.",
    });
  }
}

// PUT: Ubah paket
export async function updateProductHandler(req: Request, res: Response) {
  const productId = Number(req.params.id);

  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: "ID produk tidak valid." });
  }

  const parsed = parseProductBody(req.body);

  if (parsed.type === "invalid") {
    return res.status(400).json({ message: parsed.message });
  }

  try {
    const existing = await findProductById(productId);

    if (!existing) {
      return res.status(404).json({ message: "Produk tidak ditemukan." });
    }

    await updateProduct(productId, parsed.input);

    const product = await findProductById(productId);

    return res.json({
      message: "Produk berhasil diperbarui.",
      data: product ? serializeProduct(product) : null,
    });
  } catch (error) {
    console.error("Gagal memperbarui produk:", error);

    return res.status(500).json({
      message: "Gagal memperbarui produk.",
    });
  }
}

// DELETE: Hapus paket (ditolak bila sudah dipakai booking)
export async function deleteProductHandler(req: Request, res: Response) {
  const productId = Number(req.params.id);

  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: "ID produk tidak valid." });
  }

  try {
    const existing = await findProductById(productId);

    if (!existing) {
      return res.status(404).json({ message: "Produk tidak ditemukan." });
    }

    const bookingCount = await countBookingsForPackage(productId);

    if (bookingCount > 0) {
      return res.status(409).json({
        message: `Paket ini sudah dipakai pada ${bookingCount} pemesanan, jadi tidak bisa dihapus. Nonaktifkan saja.`,
        booking_count: bookingCount,
      });
    }

    await deleteProduct(productId);

    return res.json({
      message: "Produk berhasil dihapus.",
      id: productId,
    });
  } catch (error) {
    console.error("Gagal menghapus produk:", error);

    return res.status(500).json({
      message: "Gagal menghapus produk.",
    });
  }
}
