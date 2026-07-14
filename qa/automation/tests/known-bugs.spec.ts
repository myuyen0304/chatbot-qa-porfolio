import { test, expect } from "@playwright/test";

/**
 * Regression tests written directly against confirmed bugs in
 * qa/bug-reports/. Kept in their own file and marked test.fail() where the
 * bug is currently unfixed, per Playwright convention: the suite stays green
 * today, and Playwright will loudly report an "unexpected pass" the moment
 * someone fixes the underlying bug - a nice tripwire so this test earns its
 * keep instead of just bit-rotting as a TODO comment.
 *
 * Precondition for this file: Ollama is NOT reachable at localhost:11434
 * (true for this dev environment - Ollama isn't installed here). If you run
 * these against an environment where Ollama IS running, skip this file or
 * point --host at a port nothing is listening on.
 *
 * File naming note (see BUG-05): this test selects a model, which - because
 * app state is a global singleton, not per-session - leaks into any test
 * that later assumes "no model selected". It's named `known-bugs` (not
 * `bug-regression`) specifically so it alphabetically sorts AFTER
 * chat-validation.spec.ts (workers=1, serial), avoiding a self-inflicted
 * repeat of the exact cross-file pollution that originally surfaced BUG-05.
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
});

test(
  "BUG-01: choosing a model while Ollama is unreachable should show a graceful warning, not hang/crash silently",
  async ({ page }) => {
    test.fail(true, "See qa/bug-reports/BUG-01-unhandled-ollama-connection-error.md - no error handling exists yet");

    const modelBox = page.getByLabel("Choose Model:");
    await modelBox.click();
    await modelBox.fill("llama3.1:8b-instruct-q8_0");
    await modelBox.press("Enter");

    // Desired behavior once fixed: a clear, actionable warning toast.
    await expect(
      page.getByText(/cannot reach ollama|connection error|unable to connect/i)
    ).toBeVisible({ timeout: 8000 });
  }
);

test(
  "BUG-08: choosing a GLM model with no GLM_API_KEY set should show a graceful warning, not crash",
  async ({ page }) => {
    test.fail(
      true,
      "See qa/bug-reports/BUG-08-glm-model-missing-api-key-unhandled-crash.md - the missing-key check exists but is not caught, so it crashes the model dropdown's change handler instead of surfacing a warning"
    );

    // Precondition for this test: GLM_API_KEY is not set (true for this dev
    // environment). Unlike BUG-01's Ollama model, GLM models are already in
    // the visible dropdown choices - no custom typing needed.
    const modelBox = page.getByLabel("Choose Model:");
    await modelBox.click();
    await modelBox.fill("glm-4.5");
    await modelBox.press("Enter");

    // Desired behavior once fixed: a clear, actionable warning toast naming
    // the missing key - mirrors model.py's own ValueError message.
    await expect(
      page.getByText(/glm_api_key|api key/i)
    ).toBeVisible({ timeout: 8000 });
  }
);
