import { Router } from "express";
import * as profileController from "./customerProfile.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireCustomer } from "../../middlewares/permission.middleware.js";

const router = Router();

router.use(verifyToken, requireCustomer);

router.get("/", profileController.getProfile);
router.patch("/", profileController.updateProfile);
router.patch("/password", profileController.changePassword);

export default router;