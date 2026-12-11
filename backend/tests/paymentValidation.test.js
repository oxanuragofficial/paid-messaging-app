
import test from "node:test";
import assert from "node:assert/strict";

import {
  validatePaymentAmount,
  validatePaymentDetails,
} from "../utils/paymentValidation.js";

// Amount validation tests

test("accepts minimum amount of ₹1", () => {
  assert.deepEqual(validatePaymentAmount(1), {
    valid: true,
    value: 1,
  });
});

test("accepts maximum amount of ₹1999", () => {
  assert.deepEqual(validatePaymentAmount(1999), {
    valid: true,
    value: 1999,
  });
});

test("accepts digit strings from payment form", () => {
  assert.equal(validatePaymentAmount("100").value, 100);
});

test("rejects amount below ₹1", () => {
  assert.equal(validatePaymentAmount(0).valid, false);
});

test("rejects amount above ₹1999", () => {
  assert.equal(validatePaymentAmount(2000).valid, false);
});

test("rejects negative amounts", () => {
  assert.equal(validatePaymentAmount(-100).valid, false);
});

test("rejects decimal amounts", () => {
  assert.equal(validatePaymentAmount(10.5).valid, false);
});

test("rejects non-numeric strings", () => {
  assert.equal(validatePaymentAmount("abc").valid, false);
});

test("rejects boolean amounts", () => {
  assert.equal(validatePaymentAmount(true).valid, false);
});

test("rejects null amounts", () => {
  assert.equal(validatePaymentAmount(null).valid, false);
});

test("rejects array amounts", () => {
  assert.equal(validatePaymentAmount([100]).valid, false);
});

test("rejects whitespace-only amounts", () => {
  assert.equal(validatePaymentAmount("   ").valid, false);
});

// Sender details validation tests

test("accepts optional empty sender details", () => {
  assert.deepEqual(validatePaymentDetails(undefined, undefined), {
    valid: true,
    senderName: "Anonymous",
    messageText: "",
  });
});

test("trims sender name and message", () => {
  assert.deepEqual(
    validatePaymentDetails("  Anurag  ", "  Hello  "),
    {
      valid: true,
      senderName: "Anurag",
      messageText: "Hello",
    }
  );
});

test("rejects non-string sender name", () => {
  assert.equal(validatePaymentDetails(123, "Hello").valid, false);
});

test("rejects non-string message", () => {
  assert.equal(validatePaymentDetails("Anurag", 123).valid, false);
});

test("rejects sender name longer than 60 characters", () => {
  assert.equal(
    validatePaymentDetails("A".repeat(61), "Hello").valid,
    false
  );
});

test("rejects message longer than 200 characters", () => {
  assert.equal(
    validatePaymentDetails("Anurag", "A".repeat(201)).valid,
    false
  );
});

test("accepts sender name of exactly 60 characters", () => {
  assert.equal(
    validatePaymentDetails("A".repeat(60), "Hello").valid,
    true
  );
});

test("accepts message of exactly 200 characters", () => {
  assert.equal(
    validatePaymentDetails("Anurag", "A".repeat(200)).valid,
    true
  );
});
