import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";

import { env } from "./config/env.js";
import authRoutes from "./modules/auth/auth.routes.js";
import adminCustomerRoutes from "./modules/adminCustomer/adminCustomer.routes.js";
import customerProfileRoutes from "./modules/customerProfile/customerProfile.routes.js";
import integrationRoutes from "./modules/integration/integration.routes.js";
import socialAccountRoutes from "./modules/socialAccount/socialAccount.routes.js";
import mediaRoutes from "./modules/media/media.routes.js";
import postRoutes from "./modules/post/post.routes.js";
import { startPublishWorker } from "./workers/publish.worker.js";

const app = express();

app.set("trust proxy", env.TRUST_PROXY);

// Middlewares
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Health Check
app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({ status: "ok", message: "Server is running" });
});

// Routes
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/admin/customers", adminCustomerRoutes);
app.use("/api/v1/customer/profile", customerProfileRoutes);
app.use("/api/v1/customer/integrations", integrationRoutes);
app.use("/api/v1/customer/social-accounts", socialAccountRoutes);
app.use("/api/v1/customer/media", mediaRoutes);
app.use("/api/v1/customer/posts", postRoutes);

// 404 + fallback error handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Route not found" });
});
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 ? "Something went wrong" : "Invalid request" });
});

// Start Server
app.listen(env.PORT, () => {
  console.log(`Server running on http://localhost:${env.PORT}`);
  startPublishWorker();
});