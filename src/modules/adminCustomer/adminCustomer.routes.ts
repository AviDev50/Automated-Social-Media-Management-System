import { Router } from "express";
import * as adminCustomerController from "./adminCustomer.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireSuperAdmin } from "../../middlewares/permission.middleware.js";

const router = Router();

router.use(verifyToken, requireSuperAdmin);

router.get("/", adminCustomerController.getAllCustomers);
router.get("/:id", adminCustomerController.getCustomerById);
router.patch("/:id", adminCustomerController.updateCustomer);
router.patch("/:id/approve", adminCustomerController.approveCustomer);
router.patch("/:id/reject", adminCustomerController.rejectCustomer);
router.patch("/:id/status", adminCustomerController.updateCustomerStatus);

export default router;