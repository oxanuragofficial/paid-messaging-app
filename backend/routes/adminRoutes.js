
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "crypto";
import { rateLimit } from "express-rate-limit";
import pool from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const COOKIE_NAME = "adminToken";
const SESSION_DURATION = 8 * 60 * 60 * 1000;

// Cookie configuration for cross-site frontend/backend deployment
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/api/admin",
  maxAge: SESSION_DURATION,
};

// Validate admin authentication environment variables
const requiredAdminEnv = [
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD_HASH",
  "JWT_SECRET",
];

const missingAdminEnv = requiredAdminEnv.filter(
  (key) => !process.env[key]?.trim()
);

if (missingAdminEnv.length > 0) {
  throw new Error(
    `Missing admin environment variables: ${missingAdminEnv.join(", ")}`
  );
}

if (process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must contain at least 32 characters.");
}

if (
  !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(
    process.env.ADMIN_PASSWORD_HASH
  )
) {
  throw new Error("ADMIN_PASSWORD_HASH is not a valid bcrypt hash.");
}

// Login rate limiter
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many login attempts. Try again after 15 minutes.",
    });
  },
});

// ADMIN LOGIN
router.post("/login", loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      email.length > 254 ||
      password.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const validEmail =
      email.trim().toLowerCase() ===
      process.env.ADMIN_EMAIL.trim().toLowerCase();

    const validPassword = await bcrypt.compare(
      password,
      process.env.ADMIN_PASSWORD_HASH
    );

    if (!validEmail || !validPassword) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const tokenId = randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_DURATION);

    const token = jwt.sign(
      {
        role: "admin",
        email: process.env.ADMIN_EMAIL,
        jti: tokenId,
      },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );

    await pool.query(
      `INSERT INTO admin_sessions (token_id, expires_at)
       VALUES ($1, $2)`,
      [tokenId, expiresAt]
    );

    res.cookie(COOKIE_NAME, token, cookieOptions);

    return res.status(200).json({
      success: true,
      message: "Admin login successful.",
    });
  } catch (error) {
    console.error("Admin login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process login.",
    });
  }
});

// CHECK ADMIN SESSION
router.get("/me", authMiddleware, (req, res) => {
  return res.status(200).json({
    success: true,
    admin: {
      email: req.admin.email,
      role: req.admin.role,
    },
  });
});

// ADMIN LOGOUT
router.post("/logout", authMiddleware, async (req, res) => {
  try {
    await pool.query(
      `UPDATE admin_sessions
       SET revoked_at = NOW()
       WHERE token_id = $1
         AND revoked_at IS NULL`,
      [req.admin.jti]
    );

    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      path: "/api/admin",
    });

    return res.status(200).json({
      success: true,
      message: "Admin logged out successfully.",
    });
  } catch (error) {
    console.error("Admin logout error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to log out. Please try again.",
    });
  }
});

export default router;
