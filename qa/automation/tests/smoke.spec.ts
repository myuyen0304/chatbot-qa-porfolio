import { test, expect } from "@playwright/test";

/**
 * Smoke tests for the Local RAG Chatbot Gradio UI.
 * Selectors below were derived by inspecting the live app's rendered DOM
 * (see qa/automation/tmp/explore*.js), not guessed from source alone.
 *
 * Note: `waitUntil: "networkidle"` never resolves on this app because the
 * "Output" tab wires `demo.load(..., every=1)`, which polls continuously -
 * use "load" + an explicit wait instead.
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
});

test("app loads and shows the welcome message", async ({ page }) => {
  await expect(page.getByText("Local RAG Chatbot")).toBeVisible();
   await expect(page.getByTestId("bot")).toContainText(/how can I help you today/i, { timeout: 5000 });

});

test("status starts as Ready!", async ({ page }) => {
  await expect(page.getByLabel("Status")).toHaveValue("Ready!");
});

test("all three tabs are present and switchable", async ({ page }) => {
  for (const tabName of ["Interface", "Setting", "Output"]) {
    await page.getByRole("tab", { name: new RegExp(tabName) }).click();
  }
  // last click was "Output" - its log panel should be present
  await expect(page.locator("text=Output").first()).toBeVisible();
});

test("sidebar Hide/Show Setting toggle flips the button label", async ({ page }) => {
  const toggle = page.getByRole("button", { name: /Hide Setting|Show Setting/ });
  const initialText = (await toggle.textContent())?.trim();
  await toggle.click();
  await expect(toggle).not.toHaveText(initialText ?? "");
  await toggle.click();
  await expect(toggle).toHaveText(initialText ?? "");
});

test("language selector defaults to eng and can switch to vi", async ({ page }) => {
  const engRadio = page.getByRole("radio", { name: "eng" });
  const viRadio = page.getByRole("radio", { name: "vi" });
  await expect(engRadio).toBeChecked();
  await viRadio.check();
  await expect(viRadio).toBeChecked();
  await expect(engRadio).not.toBeChecked();
});
