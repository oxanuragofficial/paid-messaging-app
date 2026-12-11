
import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createHmac } from "crypto";
import app from "../app.js";
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

function createWebhookSignature(rawBody) {
  return createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");
}
test("GET /api/health returns healthy status", async () => {
  const response = await request(app)
    .get("/api/health")
    .expect(200);

  assert.deepEqual(response.body, {
    success: true,
    status: "healthy",
    service: "Paid Message System API",
  });
});

test("GET / returns backend running status", async () => {
  const response = await request(app)
    .get("/")
    .expect(200);

  assert.equal(response.body.success, true);
  assert.equal(
    response.body.message,
    "Paid Message System backend is running!"
  );
});

test("POST /api/payments/create-order rejects malformed JSON", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .set("Content-Type", "application/json")
    .send('{"amount":');

  assert.equal(response.status, 400);

  assert.deepEqual(response.body, {
    success: false,
    message: "Invalid JSON request body.",
  });
});

test("POST /api/payments/create-order rejects oversized JSON", async () => {
  const largePayload = {
    amount: 100,
    data: "A".repeat(12 * 1024),
  };

  const response = await request(app)
    .post("/api/payments/create-order")
    .send(largePayload)
    .expect(413);

  assert.deepEqual(response.body, {
    success: false,
    message: "Request body is too large.",
  });
});

test("Unknown API routes return JSON 404", async () => {
  const response = await request(app)
    .get("/api/nonexistent")
    .expect(404);

  assert.deepEqual(response.body, {
    success: false,
    message: "API endpoint not found.",
  });
});

test("POST /api/payments/create-order rejects amount below minimum", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 0 });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});


// ========================================
// CREATE ORDER API VALIDATION TESTS
// ========================================

test("POST /api/payments/create-order rejects amount above maximum", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 2000 });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/create-order rejects decimal amount", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 100.50 });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/create-order rejects non-numeric amount", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: "invalid" });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/create-order rejects non-string sender name", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 100, name: 123, message: "Test" });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/create-order rejects sender name over 60 characters", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 100, name: "A".repeat(61), message: "Test" });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/create-order rejects message over 200 characters", async () => {
  const response = await request(app)
    .post("/api/payments/create-order")
    .send({ amount: 100, name: "Test", message: "A".repeat(201) });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

// ========================================
// PAYMENT VERIFICATION API VALIDATION TESTS
// ========================================

test("POST /api/payments/verify-payment rejects missing details", async () => {
  const response = await request(app)
    .post("/api/payments/verify-payment")
    .send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/verify-payment rejects malformed signature", async () => {
  const response = await request(app)
    .post("/api/payments/verify-payment")
    .send({
      razorpay_order_id: "order_test",
      razorpay_payment_id: "pay_test",
      razorpay_signature: "invalid",
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("POST /api/payments/verify-payment rejects incorrect signature", async () => {
  const response = await request(app)
    .post("/api/payments/verify-payment")
    .send({
      razorpay_order_id: "order_test",
      razorpay_payment_id: "pay_test",
      razorpay_signature: "0".repeat(64),
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

// ========================================
// RAZORPAY WEBHOOK SECURITY TESTS
// ========================================

test("Webhook rejects missing signature and event headers", {
  skip: !webhookSecret,
}, async () => {
  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .send('{"event":"payment.captured"}');

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, {
    success: false,
    message: "Invalid webhook request.",
  });
});

test("Webhook rejects incorrect signature", {
  skip: !webhookSecret,
}, async () => {
  const rawBody = JSON.stringify({
    event: "payment.captured",
  });

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", "0".repeat(64))
    .set("x-razorpay-event-id", "evt_invalid_signature")
    .send(rawBody);

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, {
    success: false,
    message: "Invalid webhook signature.",
  });
});

test("Webhook rejects invalid JSON with valid signature", {
  skip: !webhookSecret,
}, async () => {
  const rawBody = '{"event":invalid-json}';

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", createWebhookSignature(rawBody))
    .set("x-razorpay-event-id", "evt_invalid_json")
    .send(rawBody);

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, {
    success: false,
    message: "Invalid webhook JSON.",
  });
});

test("Webhook acknowledges unsupported events without processing payment", {
  skip: !webhookSecret,
}, async () => {
  const rawBody = JSON.stringify({
    event: "payment.failed",
  });

  const response = await request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", createWebhookSignature(rawBody))
    .set("x-razorpay-event-id", "evt_unsupported_event")
    .send(rawBody);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    message: "Event acknowledged but not processed.",
  });
});
