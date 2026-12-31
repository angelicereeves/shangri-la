import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

const viewports = [320, 375, 390, 430, 768, 1024, 1440];
const moduleRoutes = [
  "/dashboard",
  "/schedule",
  "/habits",
  "/journal",
  "/goals",
  "/growth",
  "/relationship",
  "/settings/appearance",
  "/notifications",
];

async function signIn(page: Page) {
  const account = JSON.parse(
    await readFile("test-results/browser-account.json", "utf8"),
  ) as { email: string; password: string };

  await page.goto("/login");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByRole("textbox", { name: "Password" }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
}

test.describe("rendered responsive layouts", () => {
  test("implemented modules stay within the document viewport", async ({ page }) => {
    await signIn(page);

    for (const width of viewports) {
      await page.setViewportSize({ width, height: 900 });

      for (const route of moduleRoutes) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("body")).toBeVisible();

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));

        expect(
          overflow.scrollWidth,
          `${route} overflows at ${width}px`,
        ).toBeLessThanOrEqual(overflow.clientWidth + 1);
      }
    }
  });

  test("keeps all Relationship categories visible on narrow screens", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/relationship", { waitUntil: "domcontentloaded" });

    const navigation = page.getByRole("navigation", {
      name: "Relationship workspace",
    });
    const buttons = navigation.getByRole("button");

    await expect(buttons).toHaveCount(5);

    for (let index = 0; index < 5; index += 1) {
      const box = await buttons.nth(index).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }
  });

  test("renders the shared mobile controls without intrinsic overflow", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 320, height: 900 });

    for (const route of ["/schedule", "/settings/appearance", "/notifications"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });

      const controls = page.locator(
        'input[type="date"], input[type="time"], input[type="datetime-local"], select, button',
      );

      const count = await controls.count();
      for (let index = 0; index < count; index += 1) {
        const box = await controls.nth(index).boundingBox();
        if (!box) continue;
        expect(box.x, `${route} control starts offscreen`).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, `${route} control ends offscreen`).toBeLessThanOrEqual(321);
      }
    }
  });
});
