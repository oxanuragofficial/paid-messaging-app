
import jwt from "jsonwebtoken";
import pool from "../config/db.js";

const authMiddleware = async (req, res, next) => {
  const token = req.cookies?.adminToken;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in.",
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired session. Please log in again.",
    });
  }

  if (decoded.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied.",
    });
  }

  if (!decoded.jti) {
    return res.status(401).json({
      success: false,
      message: "Invalid session. Please log in again.",
    });
  }

  try {
    const result = await pool.query(
      `SELECT token_id
       FROM admin_sessions
       WHERE token_id = $1
         AND expires_at > NOW()
         AND revoked_at IS NULL`,
      [decoded.jti]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Session expired or revoked. Please log in again.",
      });
    }

    req.admin = decoded;
    return next();
  } catch (error) {
    console.error("Admin session verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify admin session.",
    });
  }
};

export default authMiddleware;
