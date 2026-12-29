import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const click = async (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.map((v) => [
      v.id,
      v.nodes.map((n) => [n.target, n.failureSummary]),
    ]),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
test("live anonymous counts track an atomic handoff and stock changes the winner", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await click(page, "Admin/Warden");
  await audit(page);
  const guest = await browser.newContext({
    viewport: page.viewportSize(),
    colorScheme: await page.evaluate(() =>
      matchMedia("(prefers-color-scheme:dark)").matches
        ? ("dark" as const)
        : ("light" as const),
    ),
  });
  const viewer = await guest.newPage();
  await viewer.goto(
    String(await page.getByText("Read-only status").getAttribute("href")),
  );
  await expect(viewer.getByRole("status")).toContainText("Live");
  await expect(viewer.locator("main")).toContainText("2 of 3 free");
  await audit(viewer);
  await click(page, "Advance 10 minutes");
  await expect(page.locator(".board")).toContainText("Film Club");
  await click(page, "Student B");
  await expect(page.locator(".notices")).toContainText("Promoted");
  await expect(page.locator(".plans")).toContainText("P1, P2");
  await audit(page);
  await page.getByText("Reset demo", { exact: true }).click();
  await click(page, "Reset with 3 projectors");
  await click(page, "Admin/Warden");
  await click(page, "Advance 10 minutes");
  await expect(page.locator(".board")).toContainText("Theatre Club");
  await expect(viewer.locator("main")).toContainText("0 of 3 free", {
    timeout: 15000,
  });
  await expect(viewer.locator("main")).not.toContainText("Film Club");
  await guest.close();
});
test("venue and camera approval, check-in and reasoned override", async ({
  page,
}) => {
  await page.goto("/");
  await click(page, "Student A");
  await page.locator("[name=space]").selectOption("auditorium");
  await page.getByLabel("Event title").fill("Campus premiere");
  await page.locator("[name=pool]").selectOption("camera");
  await click(page, "Request booking");
  await expect(page.getByRole("alert")).toContainText("valid quantity");
  await expect(page.getByLabel("Event title")).toHaveValue("Campus premiere");
  await expect(page.locator("[name=pool]")).toHaveValue("camera");
  await audit(page);
  await page.locator("[name=quantity]").selectOption("1");
  await click(page, "Request booking");
  const plan = page.getByRole("article", { name: "Campus premiere" });
  await expect(plan).toContainText("Pending approval");
  await click(page, "Admin/Warden");
  await click(page, "Approve");
  const code = await page.locator(".otp strong").innerText();
  await click(page, "Student A");
  await plan.getByLabel("Check-in code").fill(code);
  await plan.getByRole("button", { name: "Check in" }).click();
  await expect(plan).toContainText("Checked in");
  await click(page, "Admin/Warden");
  await plan.getByLabel("Equipment tags · C1").fill("C1");
  await plan.getByRole("button", { name: "Verify handoff" }).click();
  await expect(page.getByText("Equipment on loan")).toBeVisible();
  await audit(page);
  await page.getByLabel("Equipment tags · C1").fill("C1");
  await click(page, "Verify return");
  await expect(page.getByText("Equipment on loan")).toHaveCount(0);
  await plan.getByLabel("Override reason").fill("Electrical repairs");
  await plan.getByRole("button", { name: "Override and cancel" }).click();
  await click(page, "Student A");
  await expect(page.locator(".notices")).toContainText("Electrical repairs");
});
test("two browsers share one schedule with separate desk and student access", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.locator(".access summary").click();
  await audit(page);
  await page.getByLabel("Desk name").fill("Campus arts");
  await click(page, "Create desk");
  await page.getByText("Invite students").click();
  await audit(page);
  const pass = await page.getByLabel("Student A pass").inputValue();
  const guest = await browser.newContext({ viewport: page.viewportSize() });
  try {
    const student = await guest.newPage();
    await student.goto("/");
    await student.locator(".access summary").click();
    await student.getByLabel("Private student pass").fill(pass);
    await click(student, "Join desk");
    await expect(student.locator(".otp")).toHaveCount(0);
    await student.getByLabel("Event title").fill("Poetry reading");
    await click(student, "Request booking");
    await expect(student.locator(".plans")).toContainText("Poetry reading");
    await page.reload();
    await click(page, "Approve");
    await student.reload();
    await expect(student.locator(".plans")).toContainText("Check in by");
    await audit(student);
    const code = await page.locator(".otp strong").innerText();
    await student.getByLabel("Check-in code").fill(code);
    await click(student, "Check in");
    await expect(student.locator(".plans")).toContainText("Checked in");
  } finally {
    await guest.close();
  }
});

test("maintenance closes the slot until staff reopen it", async ({ page }) => {
  await page.goto("/");
  await click(page, "Admin/Warden");
  const plan = page.getByRole("article", { name: "Debate Society" });
  await plan.getByLabel("Override reason").fill("Roof leak");
  await click(page, "Close space for this slot");
  await expect(page.locator(".board")).toContainText("Closed until");
  await audit(page);
  const closed = page.locator("article").filter({ hasText: "Reopen space" });
  await closed.getByLabel("Override reason").fill("Cleared");
  await click(page, "Reopen space");
  await expect(page.locator(".board")).toContainText("Film Club");
});
test("a stale student tab cannot book on behalf of a different student", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await click(page, "Student A");
  const other = await context.newPage();
  await other.goto("/app");
  await click(other, "Student B");
  await page.locator("[name=space]").selectOption("squash");
  await click(page, "Request booking");
  await expect(page.getByRole("main")).toContainText("different desk or role");
  await page.getByText("Refresh schedule").click();
  await page.locator("[name=space]").selectOption("squash");
  await click(page, "Request booking");
  await expect(page.locator(".plans")).toContainText("Squash Court");
});

test("an emergency closure leaves issued gear with the borrower until verified return", async ({
  page,
}) => {
  await page.goto("/");
  await click(page, "Admin/Warden");
  await click(page, "Advance 10 minutes");
  const code = await page.locator(".otp strong").innerText();
  await click(page, "Student B");
  await page.getByLabel("Check-in code").fill(code);
  await click(page, "Check in");
  await click(page, "Admin/Warden");
  await page.getByLabel("Equipment tags · P1, P2").fill("P1,P2");
  const film = page.getByRole("article", { name: "Film Club" });
  await film.getByRole("button", { name: "Verify handoff" }).click();
  await film.getByLabel("Override reason").fill("Leaking roof");
  await film.getByRole("button", { name: "Close space for this slot" }).click();
  await expect(page.locator(".board")).toContainText("Closed until");
  await click(page, "Student B");
  await expect(page.locator(".notices")).toContainText("Leaking roof");
  await expect(page.getByText("Equipment on loan")).toBeVisible();
  await click(page, "Admin/Warden");
  await page.getByLabel("Equipment tags · P1, P2").fill("P1,P2");
  await click(page, "Verify return");
  await expect(page.getByText("Equipment on loan")).toHaveCount(0);
  await expect(page.locator(".board")).toContainText("Closed until");
});
