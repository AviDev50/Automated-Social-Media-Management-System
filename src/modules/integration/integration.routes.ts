import { Router } from "express";
import * as integrationController from "./integration.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireCustomer } from "../../middlewares/permission.middleware.js";

const router = Router();

router.use(verifyToken, requireCustomer);

router.get("/", integrationController.listIntegrations);
router.get("/guides/:provider/pdf", integrationController.downloadGuidePdf);
router.get("/guides/:provider", integrationController.getGuideJson);
router.put("/cloudinary", integrationController.upsertCloudinary);
router.put("/meta", integrationController.upsertMeta);
router.put("/linkedin", integrationController.upsertLinkedIn);
router.post("/:provider/verify", integrationController.verifyIntegration);
router.delete("/:provider", integrationController.deleteIntegration);

export default router;
