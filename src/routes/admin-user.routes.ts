import { Router } from "express";

import {
  deleteUser,
  getUserDetail,
  getUserStats,
  getUsers,
  updateUser,
  updateUserStatus,
} from "../controllers/admin-user.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = Router();

// Statistik pengguna (harus di atas route /:id)
router.get("/stats", authenticateToken, getUserStats);

// Daftar pengguna
router.get("/", authenticateToken, getUsers);

// Detail pengguna
router.get("/:id", authenticateToken, getUserDetail);

// Ubah status akun pengguna
router.patch("/:id/status", authenticateToken, updateUserStatus);

// Ubah data pengguna (nama, email, role)
router.patch("/:id", authenticateToken, updateUser);

// Hapus pengguna
router.delete("/:id", authenticateToken, deleteUser);

export default router;
