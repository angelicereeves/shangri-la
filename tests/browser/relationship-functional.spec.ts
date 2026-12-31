import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

interface BrowserAccount {
  readonly role: "owner" | "recipient";
  readonly uid: string;
  readonly email: string;
  readonly password: string;
}

async function readAccounts() {
  return JSON.parse(
    await readFile("test-results/browser-accounts.json", "utf8"),
  ) as BrowserAccount[];
}

async function signIn(page: Page, account: BrowserAccount) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByRole("textbox", { name: "Password" }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/);
}

test("two isolated accounts can complete the connection and notification flow", async ({
  page,
}) => {
  const accounts = await readAccounts();
  const owner = accounts.find((account) => account.role === "owner");
  const recipient = accounts.find((account) => account.role === "recipient");

  expect(owner).toBeDefined();
  expect(recipient).toBeDefined();

  const recipientContext = await page.context().browser()!.newContext();
  const recipientPage = await recipientContext.newPage();

  try {
    await signIn(page, owner!);
    await page.goto("/relationship?section=connections");
    await page.reload();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Generate a code/ }).click();
    await page.getByRole("button", { name: "Generate code" }).click();
    const connectionCode = await page.locator(".font-mono").innerText();

    await signIn(recipientPage, recipient!);
    await recipientPage.goto("/relationship?section=connections");
    await recipientPage.getByRole("button", { name: /Enter a code/ }).click();
    await recipientPage.getByLabel("Connection code").fill(connectionCode);
    await recipientPage.getByRole("button", { name: "Submit invitation" }).click();
    await expect(
      recipientPage.getByText("Connection request submitted"),
    ).toBeVisible();

    await page.goto("/relationship?section=connections");
    await page.reload();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Notifications/ }).click();
    await expect(
      page.getByText("New connection invitation"),
    ).toBeVisible({ timeout: 15_000 });

    await page.getByText("New connection invitation").click();
    await expect(page).toHaveURL(/\/relationship\?section=connections/);
    await expect(
      page.getByText("Incoming invitations"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Accept" }).click();
    await page.getByRole("button", { name: "Accept connection" }).click();
    await expect(
      page.getByText("Connection accepted"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Browser recipient account" }),
    ).toHaveCount(2);

    await recipientPage
      .getByRole("button", { name: /Notifications/ })
      .click();
    await expect(
      recipientPage.getByText("New connection invitation"),
    ).toHaveCount(0);
  } finally {
    await recipientContext.close();
  }
});
