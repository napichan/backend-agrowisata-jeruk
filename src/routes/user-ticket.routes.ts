import { Router } from "express";

import {
  getMyTicketDetail,
  getMyTickets,
} from "../controllers/user-ticket.controller.js";
import { authenticateUserToken } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authenticateUserToken);

// GET /api/user/tickets
router.get("/", getMyTickets);

// GET /api/user/tickets/:code
router.get("/:code", getMyTicketDetail);

export default router;
