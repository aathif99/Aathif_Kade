import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { ownerToken } from "./signin";
const provider = "http://127.0.0.1:4175";
async function fixtureMail(request: APIRequestContext, email: string) {
  const r = await request.post(provider + "/test/mail", {
    headers: { "x-fixture-key": process.env.TEST_FIXTURE_KEY! },
    data: { email },
  });
  expect(r.ok()).toBe(true);
  return r.json();
}
test("verified account lifecycle, scoped inquiries, bank changes, linking and deactivation", async ({
  request,
  page,
}) => {
  const id = randomBytes(4).toString("hex"),
    password = randomBytes(18).toString("hex");
  const draft = {
    name: "Practice supplier",
    username: "user" + id,
    email: id + "@example.test",
    phone: "0770000000",
    company: "",
    role: "FARMER",
    privacy: true,
    password,
    confirmPassword: password,
  };
  const register = async (data: object) =>
    request.post("/api/public/register", { data });
  const signin = async (email: string, area = "customer") =>
    request.post("/api/public/login", { data: { email, password, area } });
  await page.goto("/register");
  await expect(page.getByLabel("Account type").locator("option")).toHaveCount(
    2,
  );
  expect((await register({ ...draft, role: "ADMIN" })).status()).toBe(400);
  expect((await register(draft)).status()).toBe(202);
  expect((await signin(draft.email)).status()).toBe(401);
  await fixtureMail(request, draft.email);
  const buyer = {
    ...draft,
    role: "WHOLESALE_BUYER",
    company: "Practice wholesaler",
    username: "buyer" + id,
    email: "buyer" + draft.email,
  };
  expect((await register(buyer)).status()).toBe(202);
  await fixtureMail(request, buyer.email);
  await register({
    ...draft,
    email: "other" + draft.email,
    username: draft.username.toUpperCase(),
  });
  await register({
    ...draft,
    email: draft.email.toUpperCase(),
    username: "extra" + id,
  });
  const login = await signin(draft.email);
  expect(login.ok()).toBe(true);
  const headers = {
      Authorization: "Bearer " + (await login.json()).access_token,
    },
    other = {
      Authorization:
        "Bearer " + (await (await signin(buyer.email)).json()).access_token,
    };
  const admin = { Authorization: "Bearer " + (await ownerToken(request)) };
  const list = await (
    await request.get("/api/admin/users?search=" + id, { headers: admin })
  ).json();
  expect(list.rows).toHaveLength(2);
  const myself = await (
    await request.get("/api/account/profile", { headers })
  ).json();
  expect(myself.role).toBe("FARMER");
  expect((await request.get("/api/owner/state", { headers })).status()).toBe(
    403,
  );
  expect((await request.get("/api/admin/users", { headers })).status()).toBe(
    403,
  );
  expect(
    (await request.get("/api/account/profile", { headers: admin })).status(),
  ).toBe(403);
  const ownerPass = await (
    await request.post("/api/public/login", {
      data: {
        area: "owner",
        email: "owner@example.test",
        password: process.env.TEST_OWNER_PASSWORD,
      },
    })
  ).json();
  expect(
    (
      await request.get("/api/admin/users", {
        headers: { Authorization: "Bearer " + ownerPass.access_token },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.get("/api/owner/state", {
        headers: { Authorization: "Bearer " + ownerPass.access_token },
      })
    ).status(),
  ).toBe(403);
  const profile = {
    name: "Updated supplier",
    username: draft.username,
    phone: draft.phone,
    company: "",
    address: "Test address",
    city: "Test city",
  };
  expect(
    (
      await request.put("/api/account/profile", {
        headers,
        data: { ...profile, role: "ADMIN" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.put("/api/account/profile", { headers, data: profile })
    ).ok(),
  ).toBe(true);
  const photo = await (
    await import("node:fs/promises")
  ).readFile("frontend/public/brand/practice-cloves.webp");
  for (let i = 0; i < 2; i++)
    expect(
      (
        await request.post("/api/account/profile/avatar", {
          headers,
          multipart: {
            photo: {
              name: "portrait.webp",
              mimeType: "image/webp",
              buffer: photo,
            },
          },
        })
      ).ok(),
    ).toBe(true);
  expect(
    (await (await request.get("/api/account/profile", { headers })).json())
      .avatar,
  ).toContain("token=");
  expect(
    (await request.delete("/api/account/profile/avatar", { headers })).ok(),
  ).toBe(true);
  const number = "000012345678";
  expect(
    (
      await request.put("/api/account/bank", {
        headers,
        data: {
          holder: "Practice supplier",
          bank: "Test bank",
          branch: "Test branch",
          number,
        },
      })
    ).ok(),
  ).toBe(true);
  const old = await (
    await request.post(provider + "/test/aged-session", {
      headers: { ...headers, "x-fixture-key": process.env.TEST_FIXTURE_KEY! },
    })
  ).json();
  expect(
    (
      await request.post("/api/account/bank/reveal", {
        headers: { Authorization: "Bearer " + old.access_token },
      })
    ).status(),
  ).toBe(403);
  const bank = await (
    await request.get("/api/account/bank", { headers })
  ).json();
  expect(bank.lastFour).toBe("5678");
  expect(JSON.stringify(bank)).not.toContain(number);
  expect(
    await (await request.get("/api/account/bank", { headers: other })).json(),
  ).toBeNull();
  expect(
    (await (await request.post("/api/account/bank/reveal", { headers })).json())
      .number,
  ).toBe(number);
  const ticket = await (
      await request.post("/api/account/inquiries", {
        headers,
        data: {
          category: "Product Inquiry",
          subject: "Pepper availability",
          message: "What is available?",
        },
      })
    ).json(),
    path = "/inquiries/" + ticket.id;
  expect(ticket.status).toBe("Pending");
  expect(
    (await request.get("/api/account" + path, { headers: other })).status(),
  ).toBe(404);
  expect(
    (
      await request.post("/api/admin" + path + "/messages", {
        headers: admin,
        data: { message: "We have received your inquiry." },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await (await request.get("/api/account" + path, { headers })).json())
      .thread.status,
  ).toBe("Replied");
  expect(
    (
      await request.post("/api/account" + path + "/messages", {
        headers,
        data: { message: "Thank you." },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.put("/api/admin" + path + "/status", {
        headers: admin,
        data: { status: "Resolved" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.put("/api/admin" + path + "/status", {
        headers: admin,
        data: { status: "Pending" },
      })
    ).ok(),
  ).toBe(true);
  const notifications = await (
    await request.get("/api/account/notifications", { headers })
  ).json();
  expect(notifications.rows.length).toBeGreaterThan(2);
  expect(JSON.stringify(notifications)).not.toContain(number);
  await request.post("/api/account/notifications/read", {
    headers,
    data: { all: true },
  });
  expect(
    (await (await request.get("/api/account/summary", { headers })).json())
      .notifications,
  ).toBe(0);
  const contact = await (
    await request.post("/api/owner/contacts", {
      headers: admin,
      data: { name: "Test farmer", phone: "", address: "", role: "farmer" },
    })
  ).json();
  const user = "/api/admin/users/" + myself.id;
  expect(
    (
      await request.put(user + "/link", {
        headers: admin,
        data: { contactId: contact.id, confirmed: true },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await (await request.get(user, { headers: admin })).json()).link.contactId,
  ).toBe(contact.id);

  const email = "changed" + draft.email;
  expect(
    (
      await request.post("/api/account/profile/email", {
        headers,
        data: { email },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await (await request.get("/api/account/profile", { headers })).json())
      .email,
  ).toBe(draft.email);
  await fixtureMail(request, email);
  expect(
    (await (await request.get("/api/account/profile", { headers })).json())
      .email,
  ).toBe(email);
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.waitForURL("**/account");
  for (const width of [320, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    for (const u of [
      "/account",
      "/account/profile",
      "/account/bank-details",
      "/account/inquiries",
      "/account/inquiries/new",
      "/account/notifications",
    ]) {
      await page.goto(u);
      await expect(page.locator("main h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        u + " " + width,
      ).toBe(true);
    }
  }
  await page.getByRole("button", { name: "Logout" }).click();
  await page.waitForURL("**/login");
  await request.post("/api/public/forgot-password", { data: { email } });
  const recovery = await fixtureMail(request, email);
  expect(
    (
      await request.put(provider + "/auth/v1/user", {
        headers: { Authorization: "Bearer " + recovery.access_token },
        data: { password: password + "2" },
      })
    ).ok(),
  ).toBe(true);
  expect((await signin(email)).status()).toBe(401);
  expect(
    (
      await request.put(user + "/status", {
        headers: admin,
        data: { active: false },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await request.get("/api/account/inquiries", { headers })).status(),
  ).toBe(403);
  expect(
    (
      await request.put(user + "/status", {
        headers: admin,
        data: { active: true },
      })
    ).ok(),
  ).toBe(true);
  expect((await request.delete("/api/account/bank", { headers })).ok()).toBe(
    true,
  );
});
