
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createHmac } from "crypto";

import { createPaymentRouter } from "../routes/paymentRouterFactory.js";

const TEST_KEY_SECRET = "mock_payment_secret_for_testing";
const TEST_WEBHOOK_SECRET = "mock_webhook_secret_for_testing";

const mockPayment = {
  id: "pay_mock_123",
  order_id: "order_mock_123",
  amount: 500,
  currency: "INR",
  status: "captured",
  method: "upi",
};

const mockOrder = {
  id: "order_mock_123",
  amount: 500,
  currency: "INR",
  status: "paid",
  notes: {
    sender_name: "Test Sender",
    message_text: "Mock payment test",
  },
};

function createMocks({
  duplicateEvent = false,
  failOnMessage = false,
} = {}) {
  const queries = [];
  let released = false;
  let createdOrderOptions;

  const client = {
    async query(sql, params = []) {
      queries.push({ sql, params });

      const normalizedSql = sql.trim().toUpperCase();

      if (
        normalizedSql === "BEGIN" ||
        normalizedSql === "COMMIT" ||
        normalizedSql === "ROLLBACK"
      ) {
        return { rows: [] };
      }

      if (normalizedSql.includes("INSERT INTO WEBHOOK_EVENTS")) {
        return {
          rows: duplicateEvent
            ? []
            : [{ event_id: params[0] }],
        };
      }

      if (normalizedSql.includes("INSERT INTO PAYMENTS")) {
        return {
          rows: [{ payment_id: params[0] }],
        };
      }

      if (normalizedSql.includes("INSERT INTO MESSAGES")) {
        if (failOnMessage) {
          throw new Error("Mock database message insert failure");
        }

        return { rows: [] };
      }

      if (normalizedSql.includes("SELECT PAYMENT_ID")) {
        return { rows: [] };
      }

      return { rows: [] };
    },

    release() {
      released = true;
    },
  };

  const database = {
    async connect() {
      return client;
    },
  };

  const razorpayClient = {
    orders: {
      async create(options) {
        createdOrderOptions = options;

        return {
          id: "order_mock_created",
          amount: options.amount,
          currency: options.currency,
          status: "created",
        };
      },

      async fetch(orderId) {
        assert.equal(orderId, mockOrder.id);
        return { ...mockOrder, notes: { ...mockOrder.notes } };
      },
    },

    payments: {
      async fetch(paymentId) {
        assert.equal(paymentId, mockPayment.id);
        return { ...mockPayment };
      },
    },
  };

  return {
    database,
    razorpayClient,
    queries,
    get released() {
      return released;
    },
    get createdOrderOptions() {
      return createdOrderOptions;
    },
  };
}

function createTestApp(options = {}) {
  const mocks = createMocks(options);

  const app = express();

  app.use(
    "/api/payments/webhook",
    express.raw({
      type: "application/json",
      limit: "100kb",
    })
  );

  app.use(express.json({ limit: "10kb" }));

  app.use(
    "/api/payments",
    createPaymentRouter({
      razorpayClient: mocks.razorpayClient,
      database: mocks.database,
      webhookSecretValue: TEST_WEBHOOK_SECRET,
      keyIdValue: "rzp_test_mock123",
      keySecretValue: TEST_KEY_SECRET,
    })
  );

  return { app, mocks };
}

function createPaymentSignature(orderId, paymentId) {
  return createHmac("sha256", TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function createWebhookSignature(rawBody) {
  return createHmac("sha256", TEST_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
}

function createCapturedWebhookEvent() {
  return {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: mockPayment.id,
          order_id: mockOrder.id,
        },
      },
    },
  };
}

// ========================================
// MOCKED CREATE ORDER TESTS
// ========================================

test("Mocked create-order creates an order without contacting Razorpay", async () => {
  const { app, mocks } = createTestApp();

  const response = await request(app)
    .post("/api/payments/create-order")
    .send({
      amount: 5,
      name: "Test Sender",
      message: "Mock payment test",
    })
    .expect(200);

  assert.equal(response.body.success, true);
  assert.equal(response.body.keyId, "rzp_test_mock123");
  assert.equal(response.body.order.id, "order_mock_created");
  assert.equal(response.body.order.amount, 500);

  assert.equal(mocks.createdOrderOptions.amount, 500);
  assert.equal(mocks.createdOrderOptions.currency, "INR");
  assert.equal(
    mocks.createdOrderOptions.notes.sender_name,
    "Test Sender"
  );
  assert.equal(
    mocks.createdOrderOptions.notes.message_text,
    "Mock payment test"
  );

  assert.equal(mocks.queries.length, 0);
});

// ========================================
// MOCKED PAYMENT VERIFICATION TESTS
// ========================================

test("Mocked verify-payment saves a valid captured payment", async () => {
  const { app, mocks } = createTestApp();

  const signature = createPaymentSignature(
    mockOrder.id,
    mockPayment.id
  );

  const response = await request(app)
    .post("/api/payments/verify-payment")
    .send({
      razorpay_order_id: mockOrder.id,
      razorpay_payment_id: mockPayment.id,
      razorpay_signature: signature,
    })
    .expect(200);

  assert.equal(response.body.success, true);
  assert.equal(
    response.body.payment.paymentId,
    mockPayment.id
  );
  assert.equal(
    response.body.payment.senderName,
    "Test Sender"
  );

  assert.ok(
    mocks.queries.some(
      (entry) => entry.sql.trim().toUpperCase() === "BEGIN"
    )
  );

  assert.ok(
    mocks.queries.some(
      (entry) => entry.sql.trim().toUpperCase() === "COMMIT"
    )
  );

  assert.equal(mocks.released, true);
});

// ========================================
// MOCKED WEBHOOK SUCCESS TESTS
// ========================================

test("Mocked webhook processes a valid captured payment", async () => {
  const { app, mocks } = createTestApp();

  const rawBody = JSON.stringify(createCapturedWebhookEvent());

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", createWebhookSignature(rawBody))
    .set("x-razorpay-event-id", "evt_mock_success")
    .send(rawBody)
    .expect(200);

  assert.deepEqual(response.body, {
    success: true,
    message: "Webhook processed successfully.",
  });

  assert.ok(
    mocks.queries.some(
      (entry) =>
        entry.sql.includes("INSERT INTO webhook_events")
    )
  );

  assert.ok(
    mocks.queries.some(
      (entry) => entry.sql.includes("INSERT INTO payments")
    )
  );

  assert.ok(
    mocks.queries.some(
      (entry) => entry.sql.includes("INSERT INTO messages")
    )
  );

  assert.equal(mocks.released, true);
});

// ========================================
// WEBHOOK IDEMPOTENCY TESTS
// ========================================

test("Mocked webhook acknowledges an already processed event", async () => {
  const { app, mocks } = createTestApp({
    duplicateEvent: true,
  });

  const rawBody = JSON.stringify(createCapturedWebhookEvent());

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", createWebhookSignature(rawBody))
    .set("x-razorpay-event-id", "evt_mock_duplicate")
    .send(rawBody)
    .expect(200);

  assert.deepEqual(response.body, {
    success: true,
    message: "Webhook event already processed.",
  });

  assert.equal(
    mocks.queries.some(
      (entry) => entry.sql.includes("INSERT INTO payments")
    ),
    false
  );

  assert.equal(mocks.released, true);
});

// ========================================
// DATABASE FAILURE AND ROLLBACK TESTS
// ========================================

test("Mocked webhook rolls back when message insertion fails", async () => {
  const { app, mocks } = createTestApp({
    failOnMessage: true,
  });

  const rawBody = JSON.stringify(createCapturedWebhookEvent());

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", createWebhookSignature(rawBody))
    .set("x-razorpay-event-id", "evt_mock_rollback")
    .send(rawBody)
    .expect(500);

  assert.deepEqual(response.body, {
    success: false,
    message: "Webhook processing failed.",
  });

  assert.ok(
    mocks.queries.some(
      (entry) => entry.sql.trim().toUpperCase() === "ROLLBACK"
    )
  );

  assert.equal(mocks.released, true);
});
