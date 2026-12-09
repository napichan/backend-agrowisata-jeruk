import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

import { PAYMENT_PROOF_DIR } from "../middlewares/upload.middleware.js";
import type { ManagedUserChanges } from "../models/admin-user.model.js";
import {
  deleteManagedUser,
  findManagedUserById,
  findManagedUserStatus,
  getManagedUserStats,
  listManagedUsers,
  updateManagedUser,
  updateManagedUserStatus,
} from "../models/admin-user.model.js";
import {
  deleteCloudinaryAsset,
  isCloudinaryProofPath,
} from "../services/cloudinary.service.js";

// GET: Daftar pengguna dengan pencarian, filter status, dan pagination
export async function getUsers(req: Request, res: Response) {
  try {
    const search = String(req.query.search ?? "").trim();

    const statusList = String(req.query.status ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    const role = String(req.query.role ?? "").trim();

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    if (
      statusList.some(
        (value) => !["active", "inactive", "blocked"].includes(value),
      )
    ) {
      return res.status(400).json({
        message: "Filter status tidak valid.",
      });
    }

    if (role && !["admin", "user"].includes(role)) {
      return res.status(400).json({
        message: "Filter role tidak valid.",
      });
    }

    if (!Number.isSafeInteger(offset)) {
      return res.status(400).json({
        message: "Nomor halaman tidak valid.",
      });
    }

    const { users, total } = await listManagedUsers({
      search,
      statuses: statusList,
      role,
      limit,
      offset,
    });

    return res.json({
      message: "Daftar pengguna berhasil diambil.",
      data: users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Gagal mengambil daftar pengguna:", error);

    return res.status(500).json({
      message: "Gagal mengambil daftar pengguna.",
    });
  }
}

// GET: Statistik ringkas pengguna per role
export async function getUserStats(_req: Request, res: Response) {
  try {
    const stats = await getManagedUserStats();

    return res.json({
      message: "Statistik pengguna berhasil diambil.",
      data: stats,
    });
  } catch (error) {
    console.error("Gagal mengambil statistik pengguna:", error);

    return res.status(500).json({
      message: "Gagal mengambil statistik pengguna.",
    });
  }
}

// GET: Detail satu pengguna
export async function getUserDetail(req: Request, res: Response) {
  try {
    const userId = Number(req.params.id);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({
        message: "ID pengguna tidak valid.",
      });
    }

    const user = await findManagedUserById(userId);

    if (!user) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    return res.json({
      message: "Detail pengguna berhasil diambil.",
      data: user,
    });
  } catch (error) {
    console.error("Gagal mengambil detail pengguna:", error);

    return res.status(500).json({
      message: "Gagal mengambil detail pengguna.",
    });
  }
}

// PATCH: Mengubah status akun pengguna
export async function updateUserStatus(req: Request, res: Response) {
  try {
    const userId = Number(req.params.id);
    const status = String(req.body?.status ?? "");

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({
        message: "ID pengguna tidak valid.",
      });
    }

    if (!["active", "inactive", "blocked"].includes(status)) {
      return res.status(400).json({
        message: "Status harus active, inactive, atau blocked.",
      });
    }

    const affectedRows = await updateManagedUserStatus(userId, status);

    if (affectedRows === 0) {
      const user = await findManagedUserStatus(userId);

      if (!user) {
        return res.status(404).json({
          message: "Pengguna tidak ditemukan.",
        });
      }

      return res.json({
        message: "Status pengguna sudah sesuai.",
        data: {
          id: user.id,
          status: user.status,
        },
      });
    }

    const user = await findManagedUserById(userId);

    return res.json({
      message: "Status pengguna berhasil diperbarui.",
      data: user,
    });
  } catch (error) {
    console.error("Gagal mengubah status pengguna:", error);

    return res.status(500).json({
      message: "Gagal mengubah status pengguna.",
    });
  }
}

// PATCH: Mengubah data pengguna (nama, email, role)
export async function updateUser(req: Request, res: Response) {
  try {
    const userId = Number(req.params.id);

    const name =
      typeof req.body?.name === "string" ? req.body.name.trim() : undefined;

    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : undefined;

    const role =
      typeof req.body?.role === "string" ? req.body.role : undefined;

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({
        message: "ID pengguna tidak valid.",
      });
    }

    if (
      (name !== undefined && (name.length === 0 || name.length > 100)) ||
      (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      (role !== undefined && !["admin", "user"].includes(role))
    ) {
      return res.status(400).json({
        message: "Data pengguna tidak valid.",
      });
    }

    const changes: ManagedUserChanges = {};

    if (name !== undefined) changes.name = name;
    if (email !== undefined) changes.email = email;
    if (role !== undefined) changes.role = role as "admin" | "user";

    if (Object.keys(changes).length === 0) {
      return res.status(400).json({
        message: "Tidak ada perubahan data yang dikirim.",
      });
    }

    try {
      await updateManagedUser(userId, changes);
    } catch (error: unknown) {
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: string }).code === "ER_DUP_ENTRY"
      ) {
        return res.status(409).json({
          message: "Email sudah digunakan pengguna lain.",
        });
      }

      throw error;
    }

    const user = await findManagedUserById(userId);

    if (!user) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    return res.json({
      message: "Data pengguna berhasil diperbarui.",
      data: user,
    });
  } catch (error) {
    console.error("Gagal memperbarui pengguna:", error);

    return res.status(500).json({
      message: "Gagal memperbarui pengguna.",
    });
  }
}

// DELETE: Menghapus akun pengguna beserta data terkaitnya secara aman
export async function deleteUser(req: Request, res: Response) {
  try {
    const userId = Number(req.params.id);
    const actingAdminId = Number(res.locals.adminId);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({
        message: "ID pengguna tidak valid.",
      });
    }

    const result = await deleteManagedUser(userId, actingAdminId);

    if (result.type === "self_delete") {
      return res.status(409).json({
        message: "Anda tidak dapat menghapus akun admin yang sedang digunakan.",
      });
    }

    if (result.type === "last_admin") {
      return res.status(409).json({
        message: "Tidak dapat menghapus satu-satunya akun admin aktif.",
      });
    }

    if (result.type === "not_found") {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    // Bersihkan berkas bukti pembayaran yang menempel pada booking pengguna tersebut.
    for (const proofPath of result.proofPaths) {
      if (isCloudinaryProofPath(proofPath)) {
        await deleteCloudinaryAsset(proofPath);
      } else {
        const abs = path.resolve(proofPath);
        const rel = path.relative(PAYMENT_PROOF_DIR, abs);
        if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
          await fs.promises.unlink(abs).catch(() => {});
        }
      }
    }

    return res.json({
      message: "Pengguna berhasil dihapus.",
    });
  } catch (error) {
    console.error("Gagal menghapus pengguna:", error);

    return res.status(500).json({
      message: "Gagal menghapus pengguna.",
    });
  }
}
