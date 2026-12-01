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

test("a citation deep link highlights the cited doc block", async ({ page }) => {
  const ticket = await signInTicket();

  await page.goto(`/sign-in?__clerk_ticket=${encodeURIComponent(ticket)}`);
  await expect(page.getByText("Recent workspaces")).toBeVisible({ timeout: 30_000 });

  const workspaceLink = page.locator('a[href^="/workspace/"]').first();
  await expect(workspaceLink).toBeVisible({ timeout: 30_000 });
  await workspaceLink.click();
  await page.waitForURL(/\/workspace\/[^/?]+/);

  const firstBlock = page.locator(".bn-block-outer[data-id]").first();
  await expect(firstBlock).toBeVisible({ timeout: 45_000 });
  const blockId = await firstBlock.getAttribute("data-id");
  expect(blockId).toBeTruthy();

  const workspacePath = new URL(page.url()).pathname;
  await page.goto(`${workspacePath}?view=doc&block=${blockId}`);

  const highlight = page.locator(".knowledge-highlight-active");
  await expect(highlight).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`.bn-block-outer[data-id="${blockId}"]`)).toHaveCSS(
    "animation-name",
    "knowledge-highlight"
  );
  await expect(highlight).toHaveCount(0, { timeout: 8_000 });
});
