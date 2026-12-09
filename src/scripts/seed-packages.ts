import "dotenv/config";

import { prisma } from "../config/database.js";

// Paket ini harus sama dengan pilihan jenis tiket di aplikasi mobile.
// Baris lama dikenali lewat alias agar id-nya tetap dipakai booking lama.
type SeedPackage = {
  name: string;
  aliases: string[];
  description: string;
  price: number;
};

const seeds: SeedPackage[] = [
  {
    name: "Petik Jeruk Langsung",
    aliases: ["Paket Petik Jeruk"],
    description:
      "Pengalaman memetik jeruk langsung di kebun. Harga per orang.",
    price: 20000,
  },
  {
    name: "Edukasi Wisata",
    aliases: ["Paket Edukasi Jeruk"],
    description:
      "Wisata edukasi budidaya dan pengenalan tanaman jeruk. Harga per orang.",
    price: 35000,
  },
  {
    name: "Wawancara Petani",
    aliases: [],
    description: "Wawancara langsung dengan petani jeruk. Harga per sesi.",
    price: 50000,
  },
  {
    name: "Penelitian Lapangan",
    aliases: [],
    description:
      "Penelitian lapangan di kebun jeruk didampingi petani. Harga per paket.",
    price: 200000,
  },
];

async function main() {
  for (const seed of seeds) {
    const existing = await prisma.packages.findFirst({
      where: { name: { in: [seed.name, ...seed.aliases] } },
      orderBy: { id: "asc" },
    });

    if (existing) {
      await prisma.packages.update({
        where: { id: existing.id },
        data: {
          name: seed.name,
          description: seed.description,
          price: seed.price,
          status: "active",
        },
      });
      console.log(`diperbarui: ${seed.name} (id ${existing.id})`);
    } else {
      const created = await prisma.packages.create({
        data: {
          name: seed.name,
          description: seed.description,
          price: seed.price,
          status: "active",
        },
      });
      console.log(`dibuat: ${seed.name} (id ${created.id})`);
    }
  }
}

main()
  .catch((error) => {
    console.error("Seed paket gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
