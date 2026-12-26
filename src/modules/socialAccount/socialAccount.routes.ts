import { Router } from "express";
import * as socialAccountController from "./socialAccount.controller.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { requireCustomer } from "../../middlewares/permission.middleware.js";

const router = Router();

// Public OAuth callbacks (protected by single-use hashed OAuthState)
router.get("/meta/callback", socialAccountController.metaCallback);
router.get("/linkedin/callback", socialAccountController.linkedInCallback);

// Authenticated customer endpoints
router.use(verifyToken, requireCustomer);

router.get("/", socialAccountController.listSocialAccounts);
router.get("/redirect-uris", socialAccountController.getRedirectUris);
router.post("/meta/connect", socialAccountController.connectMeta);
router.post("/linkedin/connect", socialAccountController.connectLinkedIn);
router.delete("/:id", socialAccountController.disconnectSocialAccount);

export default router;
