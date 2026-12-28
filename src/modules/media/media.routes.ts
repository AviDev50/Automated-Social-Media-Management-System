import { Router } from "express";
import * as mediaController from "./media.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireCustomer } from "../../middlewares/permission.middleware.js";

const router = Router();

router.use(verifyToken, requireCustomer);

router.post("/upload-signature", mediaController.createUploadSignature);
router.post("/", mediaController.registerMedia);
router.get("/", mediaController.listMedia);
router.delete("/:id", mediaController.deleteMedia);

export default router;
