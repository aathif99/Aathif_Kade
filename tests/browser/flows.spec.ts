import { ownerPage, ownerToken } from "./signin";
import { test, expect } from "@playwright/test";
test.beforeEach(async ({ request }) => {
  const response = await request.get("/api/public");
  expect(
    (await response.json()).demo,
    "Browser tests require the local practice workspace",
  ).toBe(true);
});
test("public navigation and owner modules fit all target widths", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/owner");
  await ownerPage(page);
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  for (const width of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 810 });
    for (const url of [
      "/",
      "/products",
      "/prices",
      "/contact",
      "/owner/dashboard",
      "/owner/products",
      "/owner/purchases",
      "/owner/sales",
      "/owner/inventory",
      "/owner/contacts",
      "/owner/cash",
      "/owner/reports",
      "/admin/users",
      "/admin/inquiries",
      "/admin/notifications",
    ]) {
      await page.goto(url);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(
        page.getByText("Unable to load the trading centre"),
      ).toHaveCount(0);
      if (url.startsWith("/owner"))
        await expect(page.locator("aside")).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        url + " at " + width,
      ).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});
test("mobile transaction review, receipt, catalogue search and public price privacy", async ({
  page,
  request,
}) => {
  const token = await ownerToken(request);
  const headers = { Authorization: "Bearer " + token },
    suffix = Date.now().toString(),
    name = "QA spice " + suffix,
    farmer = "Practice farmer " + suffix;
  const state = await (
    await request.get("/api/owner/state", { headers })
  ).json();
  const p = await request.post("/api/owner/products", {
    headers,
    data: {
      categoryId: state.categories[0].id,
      name,
      unit: "kg",
      image: "",
      buy: 12500,
      sell: 15000,
      visible: false,
    },
  });
  expect(p.ok()).toBe(true);
  expect(
    (await (await request.get("/api/public")).json()).products.find(
      (p: any) => p.name === name,
    ).buy,
  ).toBeNull();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/owner");
  await ownerPage(page);
  await page.getByRole("button", { name: "New Purchase" }).click();
  await page.getByRole("button", { name: "Add farmer" }).click();
  const contact = page.getByRole("dialog", { name: "Add farmer" });
  await contact.getByLabel("Contact name").fill(farmer);
  await contact.getByRole("button", { name: "Save", exact: true }).click();
  await expect(contact).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Farmer", exact: true }),
  ).toHaveValue(farmer);
  await page.getByRole("combobox", { name: "Product", exact: true }).fill(name);
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Payment type").selectOption("partial");
  await page.getByLabel("Amount (LKR)").fill("100");
  await page.getByRole("button", { name: "Review transaction" }).click();
  await expect(page.getByText("Transaction outstanding")).toContainText(
    "150.00",
  );
  await page.getByRole("button", { name: "Confirm purchase" }).click();
  const link = page.getByRole("link", { name: "Download PDF" });
  await expect(link).toBeVisible();
  const pdf = await request.get((await link.getAttribute("href"))!);
  expect(pdf.headers()["content-type"]).toContain("pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  await page.goto("/prices");
  await page.getByPlaceholder("Search products").fill(name);
  await expect(page.getByText("No prices match your search.")).toBeVisible();
  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto("/owner/inventory");
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});
