import { app } from "./app.js";
import { HOST, PORT } from "./config/app.config.js";
import { db, prisma } from "./config/database.js";

const server = app.listen(PORT, HOST, () => {
  console.log(`Backend berjalan di http://${HOST}:${PORT}`);
});

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Menerima ${signal}, menutup server dengan aman...`);

  server.close(async () => {
    await Promise.allSettled([db.end(), prisma.$disconnect()]);
    process.exit(0);
  });

  setTimeout(() => {
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
