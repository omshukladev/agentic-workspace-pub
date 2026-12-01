import { expect, test } from "@playwright/test";

async function signInTicket() {
  const secret = process.env.CLERK_SECRET_KEY;
  const userId = process.env.E2E_CLERK_USER_ID;
  if (!secret || !userId) {
    throw new Error("CLERK_SECRET_KEY and E2E_CLERK_USER_ID are required for the e2e test");
  }

  const response = await fetch("https://api.clerk.com/v1/sign_in_tokens", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ user_id: userId, expires_in_seconds: 600 }),
  });

  if (!response.ok) {
    throw new Error(`Could not create a Clerk sign in token: ${response.status}`);
  }

  const data = (await response.json()) as { token?: string };
  if (!data.token) throw new Error("Clerk returned no sign in token");
  return data.token;
}

test("organization ask streams a cited answer with a sources panel", async ({ page }) => {
  const ticket = await signInTicket();

  await page.goto(`/sign-in?__clerk_ticket=${encodeURIComponent(ticket)}`);
  await expect(page.getByText("Recent workspaces")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Ask", exact: true }).click();

  const input = page.getByPlaceholder(/payments retry policy/i);
  await input.fill("Which tables are in the blog database?");
  await input.press("Enter");

  await expect(page.getByText("Sources", { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/blog posts|posts|tables/i).first()).toBeVisible({ timeout: 60_000 });

  const answer = page.getByText(/\[\d+\]/);
  await expect(answer.first()).toBeVisible({ timeout: 60_000 });
});
