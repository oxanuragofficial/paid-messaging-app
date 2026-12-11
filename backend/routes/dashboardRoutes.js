
import express from "express";
import pool from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(authMiddleware);

// Validate YYYY-MM-DD dates
const isValidDate = (value) => {
  if (!value) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

// ========================================
// DASHBOARD STATISTICS
// ========================================
router.get("/stats", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)::INTEGER AS total_payments,
        COALESCE(SUM(amount_paise), 0)::BIGINT AS total_collected_paise,
        COUNT(*) FILTER (
          WHERE created_at >= CURRENT_DATE
        )::INTEGER AS payments_today,
        COALESCE(SUM(amount_paise) FILTER (
          WHERE created_at >= CURRENT_DATE
        ), 0)::BIGINT AS collected_today_paise
      FROM payments
      WHERE status = 'captured'
    `);

    const messageResult = await pool.query(`
      SELECT COUNT(*)::INTEGER AS total_messages
      FROM messages
    `);

    return res.status(200).json({
      success: true,
      stats: {
        totalPayments: result.rows[0].total_payments,
        totalCollectedPaise: result.rows[0].total_collected_paise,
        totalMessages: messageResult.rows[0].total_messages,
        paymentsToday: result.rows[0].payments_today,
        collectedTodayPaise: result.rows[0].collected_today_paise,
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch dashboard statistics.",
    });
  }
});

// ========================================
// PAYMENT HISTORY WITH SEARCH AND FILTERS
// ========================================
router.get("/payments", async (req, res) => {
  try {
   const parsedPage = Number.parseInt(req.query.page, 10);

const page =
  Number.isSafeInteger(parsedPage) && parsedPage > 0
    ? Math.min(parsedPage, 100000)
    : 1;

    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
    );

    const search = String(req.query.search || "").trim().slice(0, 100);
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");

    if (!isValidDate(from) || !isValidDate(to)) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Use YYYY-MM-DD.",
      });
    }

    if (from && to && from > to) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date.",
      });
    }

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(payment_id ILIKE $${values.length}
          OR order_id ILIKE $${values.length}
          OR status ILIKE $${values.length})`
      );
    }

    if (from) {
      values.push(from);
      conditions.push(`created_at >= $${values.length}::date`);
    }

    if (to) {
      values.push(to);
      conditions.push(
        `created_at < ($${values.length}::date + INTERVAL '1 day')`
      );
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `SELECT COUNT(*)::INTEGER AS total
       FROM payments
       ${whereClause}`,
      values
    );

    const total = countResult.rows[0].total;
    const totalPages = Math.ceil(total / limit);
    const offset = (page - 1) * limit;

    const result = await pool.query(
      `SELECT
        payment_id,
        order_id,
        amount_paise,
        currency,
        status,
        payment_method,
        created_at
       FROM payments
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return res.status(200).json({
      success: true,
      payments: result.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error) {
    console.error("Payment history error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch payment history.",
    });
  }
});

// ========================================
// MESSAGE HISTORY WITH SEARCH AND FILTERS
// ========================================
router.get("/messages", async (req, res) => {
  try {
    const parsedPage = Number.parseInt(req.query.page, 10);

const page =
  Number.isSafeInteger(parsedPage) && parsedPage > 0
    ? Math.min(parsedPage, 100000)
    : 1;

    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
    );

    const search = String(req.query.search || "").trim().slice(0, 100);
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");

    if (!isValidDate(from) || !isValidDate(to)) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Use YYYY-MM-DD.",
      });
    }

    if (from && to && from > to) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date.",
      });
    }

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(m.sender_name ILIKE $${values.length}
          OR m.message_text ILIKE $${values.length}
          OR m.payment_id ILIKE $${values.length})`
      );
    }

    if (from) {
      values.push(from);
      conditions.push(`m.created_at >= $${values.length}::date`);
    }

    if (to) {
      values.push(to);
      conditions.push(
        `m.created_at < ($${values.length}::date + INTERVAL '1 day')`
      );
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `SELECT COUNT(*)::INTEGER AS total
       FROM messages m
       ${whereClause}`,
      values
    );

    const total = countResult.rows[0].total;
    const totalPages = Math.ceil(total / limit);
    const offset = (page - 1) * limit;

    const result = await pool.query(
      `SELECT
        m.id,
        m.payment_id,
        m.sender_name,
        m.message_text,
        m.created_at,
        p.amount_paise,
        p.currency,
        p.payment_method
       FROM messages m
       INNER JOIN payments p
         ON p.payment_id = m.payment_id
       ${whereClause}
       ORDER BY m.created_at DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return res.status(200).json({
      success: true,
      messages: result.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error) {
    console.error("Message history error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch message history.",
    });
  }
});

export default router;
