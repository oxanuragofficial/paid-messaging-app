
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import dotenv from "dotenv";

import dashboardRoutes from "./routes/dashboardRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";

dotenv.config();

const app = express();

// Security headers
app.use(helmet());

// Validate frontend URL
const frontendUrl =
  process.env.FRONTEND_URL || "http://localhost:5173";

let parsedFrontendUrl;

try {
  parsedFrontendUrl = new URL(frontendUrl);
} catch {
  throw new Error("FRONTEND_URL must be a valid URL.");
}

if (
  parsedFrontendUrl.protocol !== "http:" &&
  parsedFrontendUrl.protocol !== "https:"
) {
  throw new Error("FRONTEND_URL must use HTTP or HTTPS.");
}

if (
  parsedFrontendUrl.pathname !== "/" ||
  parsedFrontendUrl.search ||
  parsedFrontendUrl.hash ||
  parsedFrontendUrl.username ||
  parsedFrontendUrl.password
) {
  throw new Error(
    "FRONTEND_URL must contain only the origin, without paths or credentials."
  );
}

const allowedOrigin = parsedFrontendUrl.origin;

if (
  process.env.NODE_ENV === "production" &&
  parsedFrontendUrl.protocol !== "https:"
) {
  throw new Error("Production FRONTEND_URL must use HTTPS.");
}

// CORS
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);

// Preserve the original webhook request body
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "100kb" })
);

// Request parsing
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// Global API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many requests. Please try again later.",
    });
  },
});

app.use("/api", apiLimiter);

// API routes
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/admin/dashboard", dashboardRoutes);

// Health routes
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Paid Message System backend is running!",
  });
});

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    status: "healthy",
    service: "Paid Message System API",
  });
});


// Handle unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found.",
  });
});


// Central error handler
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const status =
    Number.isInteger(err.status) &&
    err.status >= 400 &&
    err.status <= 599
      ? err.status
      : 500;

  let message = "An unexpected server error occurred.";

  if (status === 413 || err.type === "entity.too.large") {
    message = "Request body is too large.";
  } else if (status === 400 && err.type === "entity.parse.failed") {
    message = "Invalid JSON request body.";
  }

  // Expected client errors don't need error-level logging.
  if (status >= 500) {
    console.error("Server error:", err);
  } else {
    console.warn(`Client request error (${status}): ${err.message}`);
  }

  return res.status(status).json({
    success: false,
    message,
  });
});


export default app;
