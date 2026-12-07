import express from "express";
import cors from "cors";

import { isOriginAllowed } from "./config/app.config.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import userAuthRoutes from "./routes/user-auth.routes.js";
import userBookingRoutes from "./routes/user-booking.routes.js";
import userTicketRoutes from "./routes/user-ticket.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import reportRoutes from "./routes/report.routes.js";
import adminUserRoutes from "./routes/admin-user.routes.js";
import packageRoutes from "./routes/package.routes.js";
import productRoutes from "./routes/product.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import ticketRoutes from "./routes/ticket.routes.js";
import chatbotRoutes from "./routes/chatbot.routes.js";

export const app = express();

// =====================================================
// CORS — izinkan frontend yang berjalan di beda folder/port
// =====================================================

app.use(
  cors({
    origin: (origin, callback) => {
      // izinkan request tanpa origin (Postman, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      // Tolak tanpa melempar error agar browser menerima respons CORS biasa,
      // bukan halaman 500 dari Express.
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());

// =====================================================
// BERKAS UNGGAHAN (bukti transfer dari aplikasi mobile)
// =====================================================

app.use("/uploads", express.static("uploads"));

// =====================================================
// ROUTES
// =====================================================

app.use("/", healthRoutes);
app.use("/api", healthRoutes);
app.use("/api/admin", authRoutes);
app.use("/api/admin", dashboardRoutes);
app.use("/api/admin/payments", paymentRoutes);
app.use("/api/admin/reports", reportRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use("/api/admin/products", productRoutes);
app.use("/api/admin/bookings", bookingRoutes);
app.use("/api/admin/tickets", ticketRoutes);
app.use("/api/user/bookings", userBookingRoutes);
app.use("/api/user/tickets", userTicketRoutes);
app.use("/api/user", userAuthRoutes);
app.use("/api/chatbot", chatbotRoutes);
app.use("/api", packageRoutes);
