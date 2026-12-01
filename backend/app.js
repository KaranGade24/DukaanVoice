
import { timingSafeEqual } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";

import { ensureDatabase } from "./config/databaseConnection.js";
import { env } from "./config/env.js";

import authRoutes from "./modules/auth/auth.routes.js";
import categoryRoutes from "./modules/categories/category.routes.js";
import productRoutes from "./modules/products/product.routes.js";
import inventoryRoutes from "./modules/inventory/inventory.routes.js";
import supplierRoutes from "./modules/suppliers/supplier.routes.js";
import purchaseRoutes from "./modules/purchases/purchase.routes.js";
import saleRoutes from "./modules/sales/sale.routes.js";
import aiAgentRoutes from "./modules/ai-agent/ai-agent.routes.js";
import customerRoutes from "./modules/customers/customer.routes.js";

import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";

import { requestLogger } from "./middleware/requestLogger.middleware.js";

const app = express();

// --------------------------------------------------
// Application configuration
// --------------------------------------------------

app.disable("x-powered-by");
app.set("etag", false);

// --------------------------------------------------
// Global middleware
// --------------------------------------------------

app.use(requestLogger);
app.use(helmet());

app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  }),
);

app.use(express.json({ limit: "100mb" }));
app.use(cookieParser());

// --------------------------------------------------
// Root endpoint
// GET /
// --------------------------------------------------

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "DukaanVoice Backend API is running",
    version: "1.0.0",
    endpoints: {
      root: "/",
      health: "/health",
      auth: {
        signup: "POST /api/auth/signup",
        login: "POST /api/auth/login",
        profile: "GET /api/auth/me",
      },
      categories: "/api/categories",
      products: "/api/products",
      inventory: "/api/inventory",
      suppliers: "/api/suppliers",
      purchases: "/api/purchases",
      sales: "/api/sales",
      customers: "/api/customers",
      aiAgent: "/api/ai-agent",
    },
  });
});

// --------------------------------------------------
// Health endpoint
// GET /health
// Does not require MongoDB
// --------------------------------------------------

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: "ok",
    },
  });
});

// --------------------------------------------------
// API client key validation
// --------------------------------------------------

app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");

  if (env.clientApiKey && req.method !== "OPTIONS") {
    const provided = req.get("x-client-key") || "";

    const expectedBuf = Buffer.from(env.clientApiKey, "utf8");
    const providedBuf = Buffer.from(provided, "utf8");

    if (
      expectedBuf.length !== providedBuf.length ||
      !timingSafeEqual(expectedBuf, providedBuf)
    ) {
      return res.status(401).json({
        success: false,
        error: {
          code: "INVALID_CLIENT_KEY",
          message: "Invalid or missing client key",
        },
      });
    }
  }

  return next();
});

// --------------------------------------------------
// MongoDB lazy connection middleware
// Connects only when an /api request arrives
// --------------------------------------------------

app.use("/api", async (_req, res, next) => {
  try {
    await ensureDatabase();
    return next();
  } catch (error) {
    console.error("Database connection failed:", error);

    return res.status(503).json({
      success: false,
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Database service is temporarily unavailable",
      },
    });
  }
});

// --------------------------------------------------
// API routes
// --------------------------------------------------

app.use("/api/auth", authRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/sales", saleRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/ai-agent", aiAgentRoutes);

// --------------------------------------------------
// 404 handler
// --------------------------------------------------

app.use(notFoundHandler);

// --------------------------------------------------
// Global error handler
// --------------------------------------------------

app.use(errorHandler);

export default app;
