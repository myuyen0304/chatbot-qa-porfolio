# Playwright automation — Local RAG Chatbot

Smoke + regression tests for the Gradio UI. Verified working against a real
running instance (Python 3.11 venv via `uv`, `data/huggingface` embedding
model cached, Ollama **not** required for anything in this suite).

## Setup

```bash
cd qa/automation
npm install
npx playwright install chromium
```

## Run the app under test (separate terminal, from repo root)

```bash
uv sync --locked --python 3.11
uv run --python 3.11 python -m rag_chatbot --host localhost
```

Wait until `http://localhost:7860` responds (first run also downloads the
`BAAI/bge-large-en-v1.5` embedding model, ~1.3GB).

## Run the tests

```bash
npm test
```

## Important: shared backend state (BUG-05)

This app keeps its state (selected model, uploaded documents, chat memory) in
a single **process-wide singleton**, not scoped per browser session — see
`qa/bug-reports/BUG-05-global-shared-pipeline-state.md`. Consequences for this
suite:

- `playwright.config.ts` pins `workers: 1` — parallel workers would each get
  a fresh browser context but would still fight over the same backend state.
- Within `tests/chat-validation.spec.ts`, `test.describe.configure({ mode: "serial" })`
  is set and the "no model selected" assertion is ordered before the test
  that selects a model.
- `tests/known-bugs.spec.ts` is named to sort alphabetically **after**
  `chat-validation.spec.ts` for the same reason.
- Re-running the suite without restarting the Python app carries over
  whatever model was selected by the previous run — restart the app between
  full suite runs if you see `TC-020` fail unexpectedly.

## Files

- `tests/smoke.spec.ts` — page load, tabs, sidebar toggle, language switch.
- `tests/chat-validation.spec.ts` — TC-020/TC-021 client-side guards, Undo,
  Clear.
- `tests/known-bugs.spec.ts` — BUG-01 encoded as a `test.fail()` regression
  test; flips to an "unexpected pass" (visible in CI) the moment someone
  fixes the underlying error handling.
