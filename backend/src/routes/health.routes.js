import { Router } from "express";
import { getHealth } from "../controllers/health.controller.js";
import { validateQuery } from "../middleware/validateQuery.js";
import { healthQuery } from "../schemas/health.schema.js";

const router = Router();

router.get("/health", validateQuery(healthQuery), getHealth);

export default router;
