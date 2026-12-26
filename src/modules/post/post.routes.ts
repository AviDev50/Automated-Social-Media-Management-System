import { Router } from "express";
import * as postController from "./post.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireCustomer } from "../../middlewares/permission.middleware.js";

const router = Router();

router.use(verifyToken, requireCustomer);

router.post("/", postController.createPost);
router.get("/", postController.listPosts);
router.get("/:id", postController.getPost);
router.patch("/:id/targets/:targetId/reschedule", postController.rescheduleTarget);
router.post("/:id/targets/:targetId/cancel", postController.cancelTarget);
router.delete("/:id", postController.deletePost);

export default router;
