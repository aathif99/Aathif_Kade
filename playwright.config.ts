import { randomBytes, randomInt } from "node:crypto";
process.env.TEST_OWNER_PASSWORD ??= randomBytes(24).toString("hex");
process.env.TEST_OWNER_CODE ??= String(randomInt(100000, 1000000));
process.env.TEST_FIXTURE_KEY ??= randomBytes(24).toString("hex");
import { defineConfig } from "@playwright/test";
export default defineConfig({
  globalTeardown:"./tests/browser-teardown.ts",
  testDir: "./tests/browser",
  workers: 1,
  timeout: 300000,
  webServer: {
    command: "node scripts/browser-server.mjs",
    url: "http://127.0.0.1:4174/api/public",
    timeout: 120000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
  use: {
    baseURL: "http://127.0.0.1:4174",
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
  },
});
