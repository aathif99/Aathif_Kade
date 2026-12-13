import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
test("Atomic trading, balances, receipts, retries and concurrency on PostgreSQL", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "aathif-test-")),
    password = randomBytes(24).toString("hex"),
    port = 55438;
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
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
  try {
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      { env: process.env },
    );
    const { db } = await import("../backend/db.js"),
      { record } = await import("../backend/accounting.js");
    try {
      await db.settings.create({ data: { id: 1 } });
      const c = await db.category.create({ data: { name: "Pepper" } }),
        p = await db.product.create({
          data: {
            name: "Grade A",
            categoryId: c.id,
            unit: "kg",
            buy: 10000,
            sell: 15000,
          },
        });
      const farmer = await db.contact.create({
          data: { role: "farmer", name: "Test farmer" },
        }),
        buyer = await db.contact.create({
          data: { role: "buyer", name: "Test buyer" },
        });
      const purchase = {
        requestId: randomUUID(),
        kind: "purchase" as const,
        contactId: farmer.id,
        paid: 20000,
        items: [{ productId: p.id, qty: 10000, price: 10000 }],
        note: "",
      };
      await t.test("purchase and simultaneous retry post once", async () => {
        const [a, b] = await Promise.all([record(purchase), record(purchase)]);
        assert.equal(a.number, b.number);
        assert.equal(a.credit, 80000);
        assert.equal(a.cash, -20000);
        assert.equal(
          (await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock,
          10000,
        );
      });
      await t.test("weighted average cost and credit sale", async () => {
        await record({
          ...purchase,
          requestId: randomUUID(),
          items: [{ productId: p.id, qty: 10000, price: 20000 }],
        });
        const sale = await record({
          ...purchase,
          requestId: randomUUID(),
          kind: "sale",
          contactId: buyer.id,
          items: [{ productId: p.id, qty: 1000, price: 24000 }],
          paid: 0,
        });
        assert.equal(sale.cost, 15000);
        assert.equal(sale.credit, 24000);
      });
      await t.test("failed multiline sale rolls back every line", async () => {
        const before = await db.product.findUniqueOrThrow({
          where: { id: p.id },
        });
        await assert.rejects(
          record({
            ...purchase,
            requestId: randomUUID(),
            kind: "sale",
            contactId: buyer.id,
            items: [
              { productId: p.id, qty: 1000, price: 24000 },
              { productId: p.id, qty: 50000, price: 24000 },
            ],
          }),
          /Insufficient stock/,
        );
        assert.deepEqual(
          await db.product.findUnique({ where: { id: p.id } }),
          before,
        );
      });
      await t.test(
        "payment reduces debt and overpayment is rejected",
        async () => {
          const payment = {
            ...purchase,
            kind: "receive" as const,
            requestId: randomUUID(),
            contactId: buyer.id,
            items: [],
            paid: 24000,
          };
          assert.equal((await record(payment)).credit, -24000);
          await assert.rejects(
            record({ ...payment, requestId: randomUUID() }),
            /exceeds/,
          );
        },
      );
      await t.test("branding is preserved on issued documents", async () => {
        await db.settings.update({
          where: { id: 1 },
          data: { name: "Updated brand" },
        });
        const e = await db.entry.findUniqueOrThrow({
          where: { requestId: purchase.requestId },
        });
        assert.equal((e.snapshot as any).brand.name, "Aathif & Co. Spices");
      });
    } finally {
      await db.$disconnect();
    }
  } finally {
    await pg.stop();
    if (
      path.dirname(path.resolve(dir)) !== path.resolve(tmpdir()) ||
      !path.basename(dir).startsWith("aathif-test-")
    )
      throw Error("Unexpected test directory");
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
  }
});
