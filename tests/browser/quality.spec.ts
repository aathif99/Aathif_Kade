import { ownerPage, ownerToken } from "./signin";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("accessibility of public pages, navigation, dashboard and transaction form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/products", "/prices", "/contact", "/owner"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      route,
    ).toEqual([]);
  }
  await ownerPage(page);
  await page.getByRole("button", { name: "New Sale" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("owner image lifecycle, branding, cash entries, backup and protected endpoints", async ({
  request,
}) => {
  expect((await request.get("/api/owner/state")).status()).toEqual(401);
  expect((await request.get("/api/owner/backup")).status()).toEqual(401);
  expect((await request.get("/api/receipt/missing")).status()).toEqual(404);
  const token = await ownerToken(request),
    headers = { Authorization: "Bearer " + token };
  const { readFile } = await import("node:fs/promises");
  const up = await request.post("/api/owner/images", {
    headers: { ...headers, "Content-Type": "image/webp" },
    data: await readFile("frontend/public/brand/practice-cloves.webp"),
  });
  expect(up.ok()).toBe(true);
  const { url } = await up.json();
  expect(
    (await request.get(url.replace("-large.webp", "-small.webp"))).ok(),
  ).toBe(true);
  const { brand } = await (await request.get("/api/public")).json();
  const update = await request.put("/api/owner/settings", {
    headers,
    data: { ...brand, name: "Test trading centre", logo: url },
  });
  expect(update.ok()).toBe(true);
  const issue = async (kind: string, paid: number, note = "") => {
    const response = await request.post("/api/owner/entries", {
      headers,
      data: { kind, paid, note, requestId: crypto.randomUUID() },
    });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  await issue("deposit", 100000);
  const e = await issue("expense", 5000, "Practice transport");
  const backup = await (
    await request.get("/api/owner/backup", { headers })
  ).json();
  expect(
    backup.entries.find((row: any) => row.number === e.number).snapshot.brand
      .logo,
  ).toEqual(url);
  await request.put("/api/owner/settings", { headers, data: brand });
  const pdf = await request.get("/api/receipt/" + e.share);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
});
test("mobile public home stays usable on a simulated slower connection", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 100,
    downloadThroughput: 180000,
    uploadThroughput: 90000,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Today’s Buying Prices", exact: true }),
  ).toBeVisible({ timeout: 45000 });
  await page
    .locator(".heroImage img")
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode();
    });
  expect(
    await page
      .locator(".heroImage img")
      .evaluate((el: HTMLImageElement) => el.naturalWidth),
  ).toBeLessThanOrEqual(960);
});
