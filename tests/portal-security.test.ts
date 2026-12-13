import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { encryptNumber, decryptNumber } from "../backend/bank-crypto.js";
import { registration } from "../backend/auth.js";
test("bank ciphertext is random, authenticated and bound to its customer", () => {
  process.env.BANK_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const n = "000012345678",
    first = encryptNumber(n, "customer-a"),
    second = encryptNumber(n, "customer-a");
  assert.notEqual(first, second);
  assert.ok(!first.includes(n));
  assert.equal(decryptNumber(first, "customer-a"), n);
  assert.throws(() => decryptNumber(first, "customer-b"));
  const parts = first.split(".");
  const tag = Buffer.from(parts[1], "base64");
  tag[0] ^= 1;
  parts[1] = tag.toString("base64");
  assert.throws(() => decryptNumber(parts.join("."), "customer-a"));
  delete process.env.BANK_ENCRYPTION_KEY;
  assert.throws(() => encryptNumber(n, "customer-a"));
});
test("public registration accepts only explicit customer attributes and normalizes identifiers", () => {
  const v = {
    name: "Test customer",
    email: "TEST@example.TEST",
    phone: "0770000000",
    username: " Test.User ",
    role: "FARMER",
    privacy: true,
    password: "test-password-long",
    confirmPassword: "test-password-long",
  };
  assert.equal(registration.parse(v).email, "test@example.test");
  assert.equal(registration.parse(v).username, "test.user");
  for (const changed of [
    { role: "ADMIN" },
    { role: "OWNER" },
    { active: true },
    { privacy: false },
    { confirmPassword: "different" },
  ])
    assert.equal(registration.safeParse({ ...v, ...changed }).success, false);
});
