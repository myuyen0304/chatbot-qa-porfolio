# QA Portfolio — Local RAG Chatbot

A full QA pass applied to [rag-chatbot](../rag-chatbot/README.md), covering manual test
design, real bug-hunting, API testing, UI automation, and AI-native QA for
its RAG pipeline. Everything here was **actually executed** against the real
codebase (Python 3.11 venv via `uv`, live Gradio app, live Playwright runs) —
not just written from reading source.

## Contents

| Folder | What's in it |
|---|---|
| [`test-plan/`](test-plan/test-plan.md) | Scope, test types, environment, risk areas |
| [`test-cases/`](test-cases/test-cases.csv) | 35 manual test cases (functional/negative/regression/exploratory) |
| [`bug-reports/`](bug-reports/) | 7 real bugs, each with a runnable repro (script or documented live-app run) |
| [`postman/`](postman/) | Postman collection for the Ollama API surface the app depends on |
| [`automation/`](automation/) | Playwright suite — 10 tests, run and passing against the live app |
| [`ai-eval/`](ai-eval/) | RAG-specific eval: retrieval hit-rate (run, real result) + prompt-regression harness (written, ready to run) |

## Bugs found (severity order)

| ID | Summary | How verified |
|---|---|---|
| [BUG-02](bug-reports/BUG-02-non-latin-text-stripped.md) | Ingestion regex silently deletes all CJK/Cyrillic/Thai text | Repro script |
| [BUG-04](bug-reports/BUG-04-silent-ollama-autostart-failure.md) | Silent failure auto-starting `ollama serve` when the binary is missing | **Live app run** |
| [BUG-05](bug-reports/BUG-05-global-shared-pipeline-state.md) | Backend state is a global singleton, not per browser session | **Found via Playwright flakiness**, confirmed live |
| [BUG-01](bug-reports/BUG-01-unhandled-ollama-connection-error.md) | Unreachable Ollama crashes UI callbacks (no try/except) | Repro script |
| [BUG-06](bug-reports/BUG-06-csv-upload-crashes-ingestion.md) | `.csv` upload (an advertised file type) crashes ingestion | Repro against real `fitz`, **verified live** |
| [BUG-03](bug-reports/BUG-03-vector-store-not-persisted.md) | `LocalVectorStore`/Chroma config is dead code — no persistence | Static (grep-confirmed dead code), **verified live** |
| [BUG-07](bug-reports/BUG-07-openai-model-missing-api-key-unhandled-crash.md) | Custom-typed OpenAI model + missing `OPENAI_API_KEY` crashes chat with unhandled `AuthenticationError` | **Live app run** |

## Environment notes

This dev machine has no Ollama installed — that gap itself became evidence
for BUG-04 and BUG-01, and is why `ai-eval/prompt_regression.py` and some
model-pull test cases are documented rather than executed. Where a live LLM
was unavailable, retrieval-only and client-side-validation paths were used
instead so findings stayed real rather than hypothetical.

## Quickest way to review this work

1. Skim `bug-reports/` — each file is self-contained (repro steps, expected
   vs. actual, suggested fix).
2. `cd qa/automation && npm test` (with the app running per its README) to
   watch the suite execute.
3. `qa/ai-eval/results/retrieval_eval_result.json` for the one concrete AI
   eval finding (a real retrieval miss, not a fabricated example).
