import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import * as authController from "./auth.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";

const router = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10 });

const registerLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5 });

router.post("/register", registerLimiter, authController.register);
router.post("/login", loginLimiter, authController.login);
router.post("/refresh", authController.refreshToken);
router.post("/logout", authController.logout);
router.get("/me", verifyToken, authController.getMe);

export default router;