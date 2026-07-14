import { test, expect } from "@playwright/test";

/**
 * TC-015 in qa/my-work/test-cases.csv: chat should still work via
 * SimpleChatEngine (no retrieval) when zero documents have been uploaded -
 * see rag_chatbot/core/engine.py's `len(nodes) == 0` branch.
 *
 * Kept in its own file, separate from chat-validation.spec.ts, because this
 * test needs a REAL model response (not just client-side validation like
 * TC-021), so it's slower and depends on an external call succeeding -
 * isolating it keeps the fast validation suite fast and lets this one be
 * skipped/re-run on its own.
 *
 * Model choice: can't use an Ollama model (Ollama isn't reachable in this
 * dev environment - see known-bugs.spec.ts's precondition note), and can't
 * use an OpenAI model (gpt-4 crashes on send with no OPENAI_API_KEY set -
 * see BUG-07). GLM_API_KEY IS set in this dev environment, and model.py's
 * GLMModel subclass (the fix for BUG-GLM-01) means glm-4.5 actually
 * completes a real response instead of raising - so it's the one model name
 * that can give a real, non-crashing chat reply here today.
 *
 * "Zero documents uploaded" is itself global backend state (see BUG-05): if
 * an earlier `npm test` run left documents ingested and the app was never
 * restarted, this precondition silently breaks. beforeEach clicks Reset
 * (when present) first, same fix as upload.spec.ts.
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);

  const resetBtn = page.getByRole("button", { name: /reset/i });
  if (await resetBtn.isVisible().catch(() => false)) {
    await resetBtn.click();
    await expect(page.getByLabel("Status")).toHaveValue("Ready!", { timeout: 10000 });
  }
});

test("TC-015: chat with zero documents uploaded still answers, via SimpleChatEngine", async ({ page }) => {
  // Confirmed by running this test: _get_respone() in ui.py calls
  // pipeline.query() and blocks on it BEFORE yielding anything back to the
  // UI - so the user's own message bubble doesn't even render until the
  // first streamed token comes back. The default 30s suite-wide timeout
  // (playwright.config.ts) isn't enough headroom for a real GLM round trip
  // on top of that; give this specific test more room.
  test.setTimeout(60_000);

  const modelBox = page.getByLabel("Choose Model:");
  await modelBox.click();
  await modelBox.fill("glm-4.5");
  await modelBox.press("Enter");

  // Count existing "Copy message" buttons instead of asserting exact reply
  // text - the LLM's wording isn't deterministic, but a completed turn
  // always adds exactly two of these buttons: one on the user's own bubble,
  // one on the bot's reply (confirmed by running this test and inspecting
  // the failure screenshot - both roles render a copy button, not just bot).
  const copyButtons = page.getByRole("button", { name: "Copy message" });
  const countBefore = await copyButtons.count();

  const messageBox = page.getByPlaceholder("Enter you message:");
  await messageBox.fill("Hello, who are you?");
  await messageBox.press("Enter");

  // Real GLM API call in flight - give it real time, not the 5s used for
  // client-side-only validations like TC-021.
  await expect(copyButtons).toHaveCount(countBefore + 2, { timeout: 50_000 });
  await expect(page.locator(".error, .toast.error")).toHaveCount(0);
});
