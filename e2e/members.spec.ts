import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("a named third student books privately with a distinct pass", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.locator(".access summary").click();
  await page.getByLabel("Desk name").fill("Film Society");
  await page.getByRole("button", { name: "Create desk" }).click();
  await page.getByText("Invite students").click();
  const first = await page.getByLabel("Student A pass").inputValue();
  await page.getByLabel("Student name or alias").fill("Mira");
  await page.getByRole("button", { name: "Add student" }).click();
  const added = page.getByLabel("Mira pass");
  await expect(added).toBeHidden();
  await page.getByText("Reveal pass for Mira").click();
  await expect(added).toBeVisible();
  await expect(page.locator("#sync")).toContainText("Live ·", {
    timeout: 12000,
  });
  await expect(page.locator("#sync")).not.toContainText("Schedule changed");
  await page.locator("h1").click();
  await expect(page.getByLabel("Student A pass")).toHaveValue(first);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  const guest = await browser.newContext({ viewport: page.viewportSize() });
  try {
    const student = await guest.newPage();
    await student.goto("/");
    await student.locator(".access summary").click();
    await student
      .getByLabel("Private student pass")
      .fill(await added.inputValue());
    await student.getByRole("button", { name: "Join desk" }).click();
    await expect(student.locator("header")).toContainText("Mira");
    await expect(student.locator("#invites")).toHaveCount(0);
    await student.locator("[name=space]").selectOption("squash");
    await student.getByRole("button", { name: "Request booking" }).click();
    await expect(page.locator("#schedule")).toContainText("Mira", {
      timeout: 12000,
    });
    await expect(page.locator("#schedule")).toContainText("Squash Court");
    await expect(added).toBeVisible();
    await expect(page.getByLabel("Student A pass")).toBeHidden();
  } finally {
    await guest.close();
  }
});
