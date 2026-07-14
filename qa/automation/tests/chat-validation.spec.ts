import { test, expect } from "@playwright/test";

/**
 * These flows are validated client-side before any Ollama/LLM call is made
 * (see rag_chatbot/ui/ui.py: _get_respone), so they are safe to automate
 * without a live Ollama server - matches TC-021 in qa/test-cases/test-cases.csv.
 *
 * TC-020 (asserts NO model is selected) used to live in this file, ordered
 * before TC-021. It was moved to tests/00-model-guard.spec.ts because
 * "selected model" is global server-side state (see BUG-05), not scoped to
 * a browser session/page - ordering it before TC-021 in this file wasn't
 * enough, since OTHER spec files (e.g. known-bugs.spec.ts) also select a
 * model and run in the same suite. See that file's comment for details.
 */
test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
});

test("TC-021: submitting an empty message (with a model already chosen) shows the 'enter your message' guard", async ({ page }) => {
  // Finding: the model-selected check runs BEFORE the empty-message check in
  // ui.py._get_respone(), so with no model chosen an empty submit always
  // shows "choose a model", never this guard. A model must be selected first
  // to exercise this specific validation in isolation. Use an OpenAI model
  // name so no live Ollama call is triggered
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
