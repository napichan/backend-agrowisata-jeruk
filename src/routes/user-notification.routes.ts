import { Router } from "express";

import {
  getMyNotifications,
  readAllMyNotifications,
  readMyNotification,
  removeAllMyNotifications,
  removeMyNotification,
} from "../controllers/notification.controller.js";
import { authenticateUserToken } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authenticateUserToken);

// GET /api/user/notifications
router.get("/", getMyNotifications);

// PATCH /api/user/notifications/read-all
router.patch("/read-all", readAllMyNotifications);

// PATCH /api/user/notifications/:id/read
router.patch("/:id/read", readMyNotification);

// DELETE /api/user/notifications/:id
router.delete("/:id", removeMyNotification);

// DELETE /api/user/notifications
router.delete("/", removeAllMyNotifications);

export default router;
