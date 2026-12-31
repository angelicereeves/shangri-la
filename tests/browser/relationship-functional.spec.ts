import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

interface BrowserAccount {
  readonly role: "owner" | "recipient" | "sharing-owner" | "sharing-recipient";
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

test("Growth skill sharing grants view access and revokes it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const accounts = await readAccounts();
  const owner = accounts.find((account) => account.role === "sharing-owner");
  const recipient = accounts.find((account) => account.role === "sharing-recipient");
  const recipientContext = await page.context().browser()!.newContext();
  const recipientPage = await recipientContext.newPage();
  const skillTitle = `Browser skill ${Date.now()}`;

  try {
    await signIn(page, owner!);
    await page.goto("/relationship?section=relationships");
    await page.getByRole("button", { name: /Add (your first )?relationship/ }).first().click();
    await page.getByLabel("Name").fill("Browser connection");
    await page.getByRole("button", { name: "Create relationship" }).click();

    await page.goto("/relationship?section=connections");
    await page.getByRole("button", { name: /Generate a code/ }).click();
    await page.getByLabel("Personal relationship record").selectOption({ label: "Browser connection" });
    await page.getByRole("button", { name: "Generate code" }).click();
    const connectionCode = await page.locator(".font-mono").innerText();

    await signIn(recipientPage, recipient!);
    await recipientPage.goto("/relationship?section=connections");
    await recipientPage.getByRole("button", { name: /Enter a code/ }).click();
    await recipientPage.getByLabel("Connection code").fill(connectionCode);
    await recipientPage.getByRole("button", { name: "Submit invitation" }).click();
    await expect(recipientPage.getByText("Connection request submitted")).toBeVisible();

    await page.goto("/relationship?section=connections");
    await page.reload();
    await page.getByRole("button", { name: /Notifications/ }).click();
    await expect(page.getByText("New connection invitation")).toBeVisible({ timeout: 15_000 });
    await page.getByText("New connection invitation").click();
    await page.getByRole("button", { name: "Accept" }).click();
    await page.getByRole("button", { name: "Accept connection" }).click();
    await expect(page.getByText("Connection accepted")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Browser .*recipient account/ }),
    ).toHaveCount(2);

    await page.goto("/growth");
    await page.getByRole("button", { name: "Skills", exact: true }).first().click();
    await page.getByRole("button", { name: "New skill" }).click();
    await page.getByLabel("Skill title").fill(skillTitle);
    await page.getByLabel("Description").fill("Created by the browser release smoke test.");
    await page.getByRole("button", { name: "Create skill" }).click();
    await expect(page.getByText(skillTitle).first()).toBeVisible({ timeout: 15_000 });

    await page.goto("/relationship?section=sharing");
    await page.getByRole("button", { name: "Share resources" }).click();
    await page.getByRole("combobox").first().selectOption({ label: "Browser connection" });
    await page.getByRole("button", { name: "Growth" }).click();
    if (await page.getByRole("button", { name: "Change resource type" }).isVisible()) {
      await page.getByRole("button", { name: "Change resource type" }).click();
    }
    await page.getByRole("button", { name: "Skills" }).last().click();
    await page.getByRole("button", { name: skillTitle }).click();
    const sharedAccess = page.getByRole("button", { name: /^Shared Allow your connected/ });
    await expect(sharedAccess).toBeEnabled();
    await sharedAccess.click();
    await expect(sharedAccess).toHaveAttribute("aria-pressed", "true");
    const saveSharing = page.getByRole("button", { name: "Save sharing" });
    await expect(saveSharing).toBeEnabled();
    await saveSharing.click();
    await page.getByRole("button", { name: "Confirm and save" }).click();
    await expect(page.getByRole("button", { name: new RegExp(skillTitle) }).first()).toBeVisible({ timeout: 15_000 });

    await recipientPage.goto("/relationship?section=shared-with-me");
    await expect(recipientPage.getByText(skillTitle)).toBeVisible({ timeout: 15_000 });
    await expect(recipientPage.getByRole("button", { name: /Save|Edit access/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Revoke access" }).click();
    await page.getByRole("button", { name: "Revoke access" }).last().click();
    await expect(page.getByText("No active sharing grants")).toBeVisible({ timeout: 15_000 });
    await recipientPage.reload();
    await expect(recipientPage.getByText(skillTitle)).toHaveCount(0);
  } finally {
    await recipientContext.close();
  }
});

test("Schedule date-specific structural editing applies and persists", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const accounts = await readAccounts();
  const owner = accounts.find((account) => account.role === "owner");
  const title = `Browser schedule activity ${Date.now()}`;

  await signIn(page, owner!);
  await page.goto("/schedule");
  await expect(page.getByRole("button", { name: "Add Activity" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Add Activity" }).click();
  await page.getByLabel("Activity title").fill(title);
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByRole("heading", { name: "Review schedule changes" })).toBeVisible({ timeout: 15_000 });
  const apply = page.getByRole("button", { name: "Apply changes" });
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 15_000 });
});
