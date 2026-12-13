import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { Problem } from "./accounting.js";
function key() {
  const k = Buffer.from(process.env.BANK_ENCRYPTION_KEY || "", "base64");
  if (k.length !== 32)
    throw new Problem(
      "Bank storage requires a configured encryption key.",
      503,
    );
  return k;
}
export function encryptNumber(value: string, user: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(Buffer.from(user));
  const data = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((v) => v.toString("base64")).join(".");
}
export function decryptNumber(value: string, user: string) {
  const [iv, tag, data] = value.split(".").map((v) => Buffer.from(v, "base64"));
  const c = createDecipheriv("aes-256-gcm", key(), iv);
  c.setAAD(Buffer.from(user));
  c.setAuthTag(tag);
  return Buffer.concat([c.update(data), c.final()]).toString("utf8");
}
