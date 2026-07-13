import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  fullyParallel: false,
  // workers=1: the app under test keeps its state (selected model, ingested
  // docs, chat memory) in a single process-wide singleton, not scoped per
  // browser session (see qa/bug-reports/BUG-06-global-shared-pipeline-state.md).
  // Running spec files in parallel workers would make tests flaky purely
  // because of that bug, not because of the tests. Revisit once BUG-06 is fixed.
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:7860",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
