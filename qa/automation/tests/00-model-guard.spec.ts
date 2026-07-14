import { test, expect } from "@playwright/test";

/**
 * TC-020 needs the backend's "no model selected" state to still be clean.
 *
 * That state is global server-side state (see BUG-05), not scoped to a
 * browser session/page - so this assertion is only reliable if NOTHING else
 * in the whole suite has selected a model yet, not just nothing earlier in
 * this file. Originally this test lived in chat-validation.spec.ts, ordered
 * before TC-021 in the same file - but Playwright still runs OTHER spec
 * files (e.g. known-bugs.spec.ts, which selects an Ollama model) in the same
 * `npm test` run, and that selection leaked into this test's shared backend,
 * making it fail with the app mid-response ("Loading response") instead of
 * showing the guard message.
 *
 * Fix: extracted into its own file with a "00-" prefix so Playwright's
 * default alphabetical file ordering (fullyParallel: false, workers: 1 in
 * playwright.config.ts) guarantees it runs before every other spec file,
 * not just before other tests in the same file. This is a workaround for
 * BUG-05, not a real fix - true test isolation requires the app itself to
 * scope pipeline state per session.
 */
test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
});

test("TC-020: sending a message with no model selected shows the 'choose a model' guard", async ({ page }) => {
  const messageBox = page.getByPlaceholder("Enter you message:");
  await messageBox.fill("Hello, is anyone there?");
  await messageBox.press("Enter");
  await expect(page.getByText("You need to choose LLM model")).toBeVisible({ timeout: 5000 });
});
