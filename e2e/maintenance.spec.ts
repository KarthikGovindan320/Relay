import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("a warden closes a vacant court and reopens it for the waiting player", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Admin/Warden").click();
  await page.getByText("Schedule maintenance", { exact: true }).click();
  await page.getByLabel("Space to block").selectOption("squash");
  await page.getByLabel("Minutes", { exact: true }).fill("30");
  await page.getByLabel("Maintenance reason").fill("Replace window");
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(result.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Block space").click();
  await expect(page.locator(".notices")).toContainText("Replace window");
  await button("Student A").click();
  await expect(
    page.getByText("Schedule maintenance", { exact: true }),
  ).toHaveCount(0);
  await page.locator('[name="space"]').selectOption("squash");
  await button("Request booking").click();
  await expect(page.locator(".plans")).toContainText("On standby");
  await expect(page.locator(".notices")).not.toContainText("Replace window");
  await button("Admin/Warden").click();
  const closure = page
    .getByRole("article")
    .filter({ has: button("Reopen space") });
  await closure.getByLabel("Override reason").fill("Repair complete");
  await button("Reopen space").click();
  await button("Student A").click();
  await expect(page.locator(".notices")).toContainText("Promoted");
  await expect(
    page.getByRole("article").filter({ hasText: "Squash Court" }),
  ).toContainText("Booked");
});
