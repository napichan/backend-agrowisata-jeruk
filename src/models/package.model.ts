import { prisma } from "../config/database.js";

// Katalog paket aktif untuk halaman landing.
export async function listActivePackages() {
  return prisma.packages.findMany({
    where: { status: "active" },
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
    },
  });
}
