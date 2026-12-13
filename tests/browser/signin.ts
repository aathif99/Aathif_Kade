import type { Page, APIRequestContext } from "@playwright/test";
export async function ownerPage(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill("owner@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_OWNER_PASSWORD!);
  await page.getByRole("button", { name: "Secure Sign In" }).click();
  await page
    .getByLabel("Authenticator code")
    .fill(process.env.TEST_OWNER_CODE!);
  await page.getByRole("button", { name: "Verify authenticator code" }).click();
  await page.waitForURL("**/admin/dashboard");
}
export async function ownerToken(request: APIRequestContext) {
  const result = await (
    await request.post("/api/public/login", {
      data: {
        area: "owner",
        email: "owner@example.test",
        password: process.env.TEST_OWNER_PASSWORD,
      },
    })
  ).json();
  const path = "http://127.0.0.1:4175/auth/v1/factors/" + result.factor,
    headers = { Authorization: "Bearer " + result.access_token };
  const challenge = await (
    await request.post(path + "/challenge", { headers })
  ).json();
  const verified = await (
    await request.post(path + "/verify", {
      headers,
      data: { challenge_id: challenge.id, code: process.env.TEST_OWNER_CODE },
    })
  ).json();
  return verified.access_token as string;
}
