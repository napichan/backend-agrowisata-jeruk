import type { NextFunction, Request, Response } from "express";

// Route yang tidak dikenal dijawab JSON, bukan halaman HTML bawaan Express.
export function notFoundHandler(_req: Request, res: Response) {
  return res.status(404).json({ message: "Endpoint tidak ditemukan." });
}

// Error handler terpusat: detail error hanya dicatat di log server, respons ke
// klien selalu generik agar stack trace/query database tidak bocor.
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  console.error("Kesalahan server tidak tertangani:", error);

  if (res.headersSent) return;

  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({ message: "Body request bukan JSON yang valid." });
    return;
  }

  res.status(500).json({ message: "Terjadi kesalahan pada server." });
}
