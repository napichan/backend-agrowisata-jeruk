import type { Express } from "express";

import adminUserRoutes from "./admin-user.routes.js";
import authRoutes from "./auth.routes.js";
import bookingRoutes from "./booking.routes.js";
import chatbotRoutes from "./chatbot.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import healthRoutes from "./health.routes.js";
import packageRoutes from "./package.routes.js";
import paymentRoutes from "./payment.routes.js";
import productRoutes from "./product.routes.js";
import reportRoutes from "./report.routes.js";
import ticketRoutes from "./ticket.routes.js";
import userAuthRoutes from "./user-auth.routes.js";
import userBookingRoutes from "./user-booking.routes.js";
import userNotificationRoutes from "./user-notification.routes.js";
import userTicketRoutes from "./user-ticket.routes.js";

export function registerRoutes(app: Express): void {
  // Health check
  app.use("/", healthRoutes);
  app.use("/api", healthRoutes);

  // Admin API
  app.use("/api/admin", authRoutes);
  app.use("/api/admin", dashboardRoutes);
  app.use("/api/admin/payments", paymentRoutes);
  app.use("/api/admin/reports", reportRoutes);
  app.use("/api/admin/users", adminUserRoutes);
  app.use("/api/admin/products", productRoutes);
  app.use("/api/admin/bookings", bookingRoutes);
  app.use("/api/admin/tickets", ticketRoutes);

  // User (Mobile/Flutter) API
  app.use("/api/user/bookings", userBookingRoutes);
  app.use("/api/user/notifications", userNotificationRoutes);
  app.use("/api/user/tickets", userTicketRoutes);
  app.use("/api/user", userAuthRoutes);

  // Public & Chatbot API
  app.use("/api/chatbot", chatbotRoutes);
  app.use("/api", packageRoutes);
}
