import { test, expect, type Page } from "@playwright/test";
import path from "path";

/**
 * Covers the "Add Documents" file upload widget (gr.Files, file_types=
 * [".txt", ".pdf", ".csv"] - see rag_chatbot/ui/ui.py:310-317).
 *
 * Selector note: Gradio renders TWO <input type="file"> elements with the
 * same data-testid="file-upload" on this page - one for "Add Documents",
 * one for the MultimodalTextbox's attach-file icon (confirmed by inspecting
 * the live DOM). getByTestId("file-upload") alone is ambiguous (strict-mode
 * violation), so this file scopes the input via the "Add Documents" label's
 * nearest ancestor block instead.
 *
 * State note (see BUG-05): uploaded documents are global backend state, not
 * per-session - unlike the selected model, there IS a working reset path
 * (`documents.change` -> Reset button -> pipeline.reset_documents()).
 * Confirmed live that leftover documents from prior runs aren't just
 * cosmetic: enough accumulated state makes later uploads slow enough to
 * blow past this suite's timeouts and look like a hang (a .pdf/.png pair
 * that normally finish in a few seconds took >15s after several unreset
 * runs, then dropped back to a few seconds again right after a reset).
 * beforeEach now clicks Reset (when present) so every test starts from a
 * clean, fast baseline regardless of what ran before it.
 *
 * Reset-button selector note: ui.py defines TWO buttons both literally
 * labelled "Reset" - a small one next to "Add Documents" (reset_doc_btn,
 * hidden until a document exists) and the big one in the bottom action row
 * (reset_btn, always visible). getByRole("button", { name: /reset/i }) was
 * ambiguous the moment any document was present (2 matches), which made
 * locator.isVisible() THROW a strict-mode violation instead of returning
 * true/false - and the old beforeEach swallowed that throw with
 * `.catch(() => false)`, silently SKIPPING the reset exactly when leftover
 * documents made it necessary. Confirmed live with a throwaway diagnostic
 * test. Fixed by scoping the reset locator to the "Add Documents" block,
 * same pattern as documentUploadInput() below, so it only ever matches the
 * one button that actually clears documents.
 *
 * Fixture note: rag-paper.pdf (a real, 1.6MB academic paper) was tried first
 * for the valid-.pdf case, but uploading it left Status stuck on "Ready!"
 * for 4+ minutes with no error/toast - looked hung, not just slow. Swapped
 * to fixtures/40-cau-phong-van-fresher-tester-anhtester.pdf (a real, ~180KB
 * PDF) to check whether the hang was specific to rag-paper.pdf's size/content
 * or a broader issue. The rag-paper.pdf hang is a separate finding, not
 * something this file tries to cover.
 *
 * Filename-locator note: Gradio renders an uploaded file's name as two
 * separate text nodes (e.g. "co-che-playwright" + ".txt"), so
 * page.getByText("co-che-playwright.txt") never matches - no single node
 * contains that full substring. The accessible name of the containing
 * table cell DOES concatenate correctly, so this file locates filenames via
 * getByRole("cell", { name: ... }) instead of getByText(...).
 */

function documentUploadInput(page: Page) {
  return page
    .getByText("Add Documents", { exact: true })
    .locator("xpath=ancestor::div[contains(@class, 'block')][1]")
    .locator('input[type="file"]');
}

function documentResetButton(page: Page) {
  return page
    .getByText("Add Documents", { exact: true })
    .locator("xpath=ancestor::div[contains(@class, 'block')][1]")
    .getByRole("button", { name: "Reset", exact: true });
}

const fixture = (name: string) => path.join(__dirname, "..", "fixtures", name);

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);

  // Reset button only renders once documents are present, so it may not
  // exist on a genuinely fresh app - only click it if it's actually there.
  const resetBtn = documentResetButton(page);
  if (await resetBtn.isVisible().catch(() => false)) {
    await resetBtn.click();
    await expect(page.getByLabel("Status")).toHaveValue("Ready!", { timeout: 10000 });
  }
});

test("uploading a valid .txt document is accepted and processing completes", async ({ page }) => {
  await documentUploadInput(page).setInputFiles(fixture("co-che-playwright.txt"));
  await expect(page.getByLabel("Status")).toHaveValue("Completed!", { timeout: 15000 });
  await expect(page.getByRole("cell", { name: "co-che-playwright.txt", exact: true })).toBeVisible();
});

test("uploading a valid .pdf document is accepted and processing completes", async ({ page }) => {
  await documentUploadInput(page).setInputFiles(fixture("40-cau-phong-van-fresher-tester-anhtester.pdf"));
  await expect(page.getByLabel("Status")).toHaveValue("Completed!", { timeout: 15000 });
  await expect(page.getByRole("cell", { name: "40-cau-phong-van-fresher-tester-anhtester.pdf", exact: true })).toBeVisible();
});

test("uploading a file with an unsupported extension (.png) is silently accepted, not rejected", async ({ page }) => {
  // Finding: file_types=[".txt", ".pdf", ".csv"] on gr.Files only filters the
  // OS file picker dialog client-side - it is not re-validated once a file
  // reaches _processing_document/_upload_document in ui.py. Confirmed live:
  // a .png upload finishes with status "Completed!" and no warning/error,
  // same as a valid file, even though it's outside the declared file_types.
  // This documents actual (surprising) behavior, not desired behavior - see
  // qa/bug-reports/ for whether this gets formalized as a numbered bug.
  await documentUploadInput(page).setInputFiles(fixture("github-event-pipeline.png"));
  await expect(page.getByLabel("Status")).toHaveValue("Completed!", { timeout: 15000 });
  await expect(page.getByRole("cell", { name: "github-event-pipeline.png", exact: true })).toBeVisible();
});
