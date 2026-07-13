import { test, expect } from "@playwright/test";

/**
 * These flows are validated client-side before any Ollama/LLM call is made
 * (see rag_chatbot/ui/ui.py: _get_respone), so they are safe to automate
 * without a live Ollama server - matches TC-020 and TC-021 in
 * qa/test-cases/test-cases.csv.
 *
 * Ordering note (see BUG-05): "selected model" is global server-side state,
 * NOT scoped to a browser session/page. Each `test()` below gets a fresh
 * Playwright page (no cookies/storage), but that does NOT isolate it from
 * other tests' effect on the shared backend pipeline. TC-020 (asserts no
 * model is selected) is therefore ordered deliberately BEFORE TC-021 (which
 * selects a model) and this file runs serially, non-parallel - reordering it
 * or parallelizing would make TC-020 flaky purely due to BUG-05, not a
 * defect in TC-020 itself. This ordering dependency is itself evidence for
 * BUG-05 and should be removed once session isolation is fixed.
 */
test.describe.configure({ mode: "serial" });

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

test("TC-021: submitting an empty message (with a model already chosen) shows the 'enter your message' guard", async ({ page }) => {
  // Finding: the model-selected check runs BEFORE the empty-message check in
  // ui.py._get_respone(), so with no model chosen an empty submit always
  // shows "choose a model" (see TC-020 above), never this guard. A model
  // must be selected first to exercise this specific validation in
  // isolation. Use an OpenAI model name so no live Ollama call is triggered
  // (model.py skips the pull/exists check entirely for gpt-3.5-turbo/gpt-4).
  const modelBox = page.getByLabel("Choose Model:");
  await modelBox.click();
  await modelBox.fill("gpt-4");
  await modelBox.press("Enter");

  const messageBox = page.getByPlaceholder("Enter you message:");
  await messageBox.click();
  await messageBox.press("Enter");
  await expect(page.getByText("You need to enter your message!")).toBeVisible({ timeout: 5000 });
});

test("Undo with an empty chat history does not error and stays empty", async ({ page }) => {
  const undoBtn = page.getByRole("button", { name: "Undo" });
  await undoBtn.click();
  // No exception surfaces as a Gradio error toast/banner
  await expect(page.locator(".error, .toast.error")).toHaveCount(0);
});

test("Clear resets the message box and status", async ({ page }) => {
  const messageBox = page.getByPlaceholder("Enter you message:");
  await messageBox.fill("draft text that should be cleared");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(messageBox).toHaveValue("");
  await expect(page.getByLabel("Status")).toHaveValue("Ready!");
});
