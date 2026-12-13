import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
const probe = createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const directory = await mkdtemp(path.join(tmpdir(), "aathif-browser-")),
  password = randomBytes(24).toString("hex");
const pg = new EmbeddedPostgres({
  databaseDir: directory,
  port,
  password,
  persistent: true,
  authMethod: "scram-sha-256",
  postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
  onLog: () => {},
});
await pg.initialise();
await pg.start();
process.env.DATABASE_URL =
  "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/postgres";
process.env.LOCAL_DEMO = "1";
process.env.NODE_ENV = "test";
delete process.env.RESEND_API_KEY;
process.env.PORT = "4174";
process.env.MEDIA_DIRECTORY = path.join(directory, "test-uploads");
const { startIdentity } = await import("../tests/identity-fixture.mjs");
const seedOwner = await startIdentity(pg, async () => {
  await pg.stop();
  if (
    path.dirname(path.resolve(directory)) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("aathif-browser-")
  )
    throw Error("Unexpected test directory");
  await rm(directory, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
});
execFileSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  { env: process.env },
);
await seedOwner();
const db = new PrismaClient();
await db.category.create({
  data: {
    name: "Test category",
    products: {
      create: {
        name: "Practice extra-long product name " + "A".repeat(85),
        unit: "kg",
        buy: 1999999999,
        sell: 2000000000,
        visible: true,
      },
    },
  },
});
await db.$disconnect();
await import("../build/backend/index.js");
