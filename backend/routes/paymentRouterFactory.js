
import express from "express";
import crypto from "crypto";
import { randomUUID } from "crypto";
import { rateLimit } from "express-rate-limit";

import razorpay from "../config/razorpay.js";
import pool from "../config/db.js";

import {
  validatePaymentAmount,
  validatePaymentDetails,
} from "../utils/paymentValidation.js";

export function createPaymentRouter({
  razorpayClient = razorpay,
  database = pool,
  webhookSecretValue = process.env.RAZORPAY_WEBHOOK_SECRET,
  keyIdValue = process.env.RAZORPAY_KEY_ID,
  keySecretValue = process.env.RAZORPAY_KEY_SECRET,
} = {}) {
  const router = express.Router();

  // ========================================
  // RAZORPAY WEBHOOK
  // ========================================

  router.post("/webhook", async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
      const webhookSecret = webhookSecretValue;
      const signature = req.headers["x-razorpay-signature"];
      const eventId = req.headers["x-razorpay-event-id"];

      if (!webhookSecret) {
        console.error("Razorpay webhook secret is missing.");

        return res.status(500).json({
          success: false,
          message: "Webhook configuration error.",
        });
      }

      if (
        !Buffer.isBuffer(req.body) ||
        typeof signature !== "string" ||
        typeof eventId !== "string" ||
        !/^[a-f0-9]{64}$/i.test(signature) ||
        !eventId.trim() ||
        eventId.trim().length > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid webhook request.",
        });
      }

      // 1. Verify webhook signature
      const expectedSignature = crypto
        .createHmac("sha256", webhookSecret)
        .update(req.body)
        .digest("hex");

      const receivedBuffer = Buffer.from(signature, "hex");
      const expectedBuffer = Buffer.from(expectedSignature, "hex");

      if (
        receivedBuffer.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid webhook signature.",
        });
      }

      // 2. Parse JSON after signature verification
      let event;

      try {
        event = JSON.parse(req.body.toString("utf8"));
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid webhook JSON.",
        });
      }

      // 3. Ignore unsupported events
      if (event.event !== "payment.captured") {
        return res.status(200).json({
          success: true,
          message: "Event acknowledged but not processed.",
        });
      }

      const paymentEntity = event.payload?.payment?.entity;

      if (
        typeof paymentEntity?.id !== "string" ||
        typeof paymentEntity?.order_id !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid payment event payload.",
        });
      }

      // 4. Verify payment and order directly with Razorpay
      const payment = await razorpayClient.payments.fetch(
        paymentEntity.id
      );

      const order = await razorpayClient.orders.fetch(
        paymentEntity.order_id
      );

      if (
        payment.id !== paymentEntity.id ||
        order.id !== paymentEntity.order_id ||
        payment.order_id !== paymentEntity.order_id ||
        payment.order_id !== order.id ||
        payment.status !== "captured" ||
        payment.amount !== order.amount ||
        payment.currency !== "INR" ||
        order.currency !== "INR" ||
        !Number.isInteger(payment.amount) ||
        payment.amount < 100 ||
        payment.amount > 199900
      ) {
        return res.status(400).json({
          success: false,
          message: "Webhook payment validation failed.",
        });
      }

      // 5. Validate sender details from Razorpay order notes
      const rawSenderName = order.notes?.sender_name;
      const rawMessageText = order.notes?.message_text;

      if (
        typeof rawSenderName !== "string" ||
        typeof rawMessageText !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid order details.",
        });
      }

      const senderName = rawSenderName.trim() || "Anonymous";
      const messageText = rawMessageText.trim();

      if (senderName.length > 60 || messageText.length > 200) {
        return res.status(400).json({
          success: false,
          message: "Order details exceed allowed length.",
        });
      }

      // 6. Save event, payment and message atomically
      client = await database.connect();

      await client.query("BEGIN");
      transactionStarted = true;

      const eventResult = await client.query(
        `INSERT INTO webhook_events (
          event_id,
          event_type
        )
        VALUES ($1, $2)
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id`,
        [eventId, event.event]
      );

      // Duplicate webhook delivery
      if (eventResult.rows.length === 0) {
        await client.query("COMMIT");
        transactionStarted = false;

        return res.status(200).json({
          success: true,
          message: "Webhook event already processed.",
        });
      }

      const paymentResult = await client.query(
        `INSERT INTO payments (
          payment_id,
          order_id,
          amount_paise,
          currency,
          status,
          payment_method
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT DO NOTHING
        RETURNING payment_id`,
        [
          payment.id,
          order.id,
          payment.amount,
          payment.currency,
          payment.status,
          payment.method || null,
        ]
      );

      // Check whether an existing payment is the same transaction
      if (paymentResult.rows.length === 0) {
        const existingResult = await client.query(
          `SELECT payment_id, order_id, amount_paise, currency, status
           FROM payments
           WHERE payment_id = $1 OR order_id = $2`,
          [payment.id, order.id]
        );

        const isSamePayment = existingResult.rows.some(
          (row) =>
            row.payment_id === payment.id &&
            row.order_id === order.id &&
            row.amount_paise === payment.amount &&
            row.currency === payment.currency &&
            row.status === payment.status
        );

        if (!isSamePayment) {
          await client.query("ROLLBACK");
          transactionStarted = false;

          return res.status(409).json({
            success: false,
            message: "Payment conflicts with an existing transaction.",
          });
        }
      }

      // Insert message or repair a missing message
      await client.query(
        `INSERT INTO messages (
          payment_id,
          sender_name,
          message_text
        )
        VALUES ($1, $2, $3)
        ON CONFLICT (payment_id) DO NOTHING`,
        [payment.id, senderName, messageText]
      );

      await client.query("COMMIT");
      transactionStarted = false;

      return res.status(200).json({
        success: true,
        message: "Webhook processed successfully.",
      });
    } catch (error) {
      if (client && transactionStarted) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Webhook rollback failed:", rollbackError);
        }
      }

      console.error("Webhook processing failed:", error.message);

      return res.status(500).json({
        success: false,
        message: "Webhook processing failed.",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  // ========================================
  // RATE LIMITERS
  // ========================================

  const createOrderLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message: "Too many payment requests. Please try again after 15 minutes.",
      });
    },
  });

  const verifyPaymentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message: "Too many verification attempts. Please try again after 15 minutes.",
      });
    },
  });

  // ========================================
  // CREATE ORDER
  // ========================================

  router.post(
    "/create-order",
    createOrderLimiter,
    async (req, res) => {
      try {
        const { amount, name, message } = req.body ?? {};

        // 1. Validate amount
        const amountValidation = validatePaymentAmount(amount);

        if (!amountValidation.valid) {
          return res.status(400).json({
            success: false,
            message: amountValidation.message,
          });
        }

        // 2. Validate sender details
        const detailsValidation = validatePaymentDetails(name, message);

        if (!detailsValidation.valid) {
          return res.status(400).json({
            success: false,
            message: detailsValidation.message,
          });
        }

        const numericAmount = amountValidation.value;
        const { senderName, messageText } = detailsValidation;

        // 3. Create Razorpay order
        const options = {
          amount: numericAmount * 100,
          currency: "INR",
          receipt: `payment_${randomUUID()}`,
          notes: {
            sender_name: senderName,
            message_text: messageText,
          },
        };

        const order = await razorpayClient.orders.create(options);

        return res.status(200).json({
          success: true,
          message: "Order created successfully.",
          keyId: keyIdValue,
          order: {
            id: order.id,
            amount: order.amount,
            currency: order.currency,
            status: order.status,
          },
        });
      } catch (error) {
        console.error("Order creation failed:", error);

        return res.status(500).json({
          success: false,
          message: "Unable to create Razorpay order.",
        });
      }
    }
  );

  // ========================================
  // VERIFY PAYMENT AND SAVE TO POSTGRESQL
  // ========================================

  router.post(
    "/verify-payment",
    verifyPaymentLimiter,
    async (req, res) => {
      let client;
      let transactionStarted = false;

      try {
        const {
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
        } = req.body ?? {};

        // 1. Validate required details
        if (
          typeof razorpay_order_id !== "string" ||
          typeof razorpay_payment_id !== "string" ||
          typeof razorpay_signature !== "string" ||
          !/^[a-f0-9]{64}$/i.test(razorpay_signature)
        ) {
          return res.status(400).json({
            success: false,
            message: "Payment verification details are incomplete.",
          });
        }

        // 2. Verify payment signature
        const generatedSignature = crypto
          .createHmac("sha256", keySecretValue)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest("hex");

        const receivedBuffer = Buffer.from(razorpay_signature, "hex");
        const generatedBuffer = Buffer.from(generatedSignature, "hex");

        if (
          receivedBuffer.length !== generatedBuffer.length ||
          !crypto.timingSafeEqual(receivedBuffer, generatedBuffer)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid payment signature.",
          });
        }

        // 3. Fetch payment and order from Razorpay
        const payment = await razorpayClient.payments.fetch(
          razorpay_payment_id
        );

        const order = await razorpayClient.orders.fetch(
          razorpay_order_id
        );

        // 4. Verify payment status and amount
        if (
          payment.id !== razorpay_payment_id ||
          order.id !== razorpay_order_id ||
          payment.order_id !== razorpay_order_id ||
          payment.status !== "captured" ||
          payment.amount !== order.amount ||
          payment.currency !== "INR" ||
          order.currency !== "INR" ||
          !Number.isInteger(payment.amount) ||
          payment.amount < 100 ||
          payment.amount > 199900
        ) {
          return res.status(400).json({
            success: false,
            message: "Payment verification failed.",
          });
        }

        // 5. Validate original details from Razorpay order notes
        const rawSenderName = order.notes?.sender_name;
        const rawMessageText = order.notes?.message_text;

        if (
          typeof rawSenderName !== "string" ||
          typeof rawMessageText !== "string"
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid payment order details.",
          });
        }

        const senderName = rawSenderName.trim() || "Anonymous";
        const messageText = rawMessageText.trim();

        if (senderName.length > 60 || messageText.length > 200) {
          return res.status(400).json({
            success: false,
            message: "Payment order details exceed the allowed length.",
          });
        }

        // 6. Connect to PostgreSQL
        client = await database.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        // 7. Save verified payment
        const paymentResult = await client.query(
          `INSERT INTO payments (
            payment_id,
            order_id,
            amount_paise,
            currency,
            status,
            payment_method
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT DO NOTHING
          RETURNING payment_id`,
          [
            payment.id,
            order.id,
            payment.amount,
            payment.currency,
            payment.status,
            payment.method || null,
          ]
        );

        // 8. Handle duplicate or conflicting payments
        if (paymentResult.rows.length === 0) {
          const existingResult = await client.query(
            `SELECT payment_id, order_id, amount_paise, currency, status
             FROM payments
             WHERE payment_id = $1 OR order_id = $2`,
            [payment.id, order.id]
          );

          const isSamePayment = existingResult.rows.some(
            (row) =>
              row.payment_id === payment.id &&
              row.order_id === order.id &&
              row.amount_paise === payment.amount &&
              row.currency === payment.currency &&
              row.status === payment.status
          );

          if (isSamePayment) {
            await client.query(
              `INSERT INTO messages (
                payment_id,
                sender_name,
                message_text
              )
              VALUES ($1, $2, $3)
              ON CONFLICT (payment_id) DO NOTHING`,
              [payment.id, senderName, messageText]
            );

            await client.query("COMMIT");
            transactionStarted = false;

            return res.status(200).json({
              success: true,
              message: "Payment was already processed.",
              paymentId: payment.id,
            });
          }

          await client.query("ROLLBACK");
          transactionStarted = false;

          return res.status(409).json({
            success: false,
            message: "Payment conflicts with an existing transaction.",
          });
        }

        // 9. Save associated message
        await client.query(
          `INSERT INTO messages (
            payment_id,
            sender_name,
            message_text
          )
          VALUES ($1, $2, $3)`,
          [payment.id, senderName, messageText]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        // 10. Return success
        return res.status(200).json({
          success: true,
          message: "Payment verified and saved successfully!",
          payment: {
            paymentId: payment.id,
            orderId: order.id,
            amount: payment.amount,
            currency: payment.currency,
            method: payment.method,
            senderName,
            message: messageText,
          },
        });
      } catch (error) {
        if (client && transactionStarted) {
          try {
            await client.query("ROLLBACK");
          } catch (rollbackError) {
            console.error("Database rollback failed:", rollbackError);
          }
        }

        console.error("Payment verification error:", error);

        return res.status(500).json({
          success: false,
          message: "Payment verification or database operation failed.",
        });
      } finally {
        if (client) {
          client.release();
        }
      }
    }
  );

  return router;
}

export default createPaymentRouter();
