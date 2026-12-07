import { Router } from "express";

import {
  createProductHandler,
  deleteProductHandler,
  getProductById,
  getProducts,
  updateProductHandler,
} from "../controllers/product.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Daftar seluruh paket (termasuk nonaktif)
router.get("/", authenticateToken, getProducts);

// Detail paket
router.get("/:id", authenticateToken, getProductById);

// Tambah paket
router.post("/", authenticateToken, createProductHandler);

// Ubah paket
router.put("/:id", authenticateToken, updateProductHandler);

// Hapus paket
router.delete("/:id", authenticateToken, deleteProductHandler);

export default router;
