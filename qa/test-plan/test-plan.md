# Test Plan — Local RAG Chatbot

## 1. Objective

Validate that the Local RAG Chatbot (Gradio UI + LlamaIndex RAG pipeline + Ollama/OpenAI LLMs +
Chroma vector store) behaves correctly for its core user journeys, degrades gracefully when
dependencies are unavailable, and produces trustworthy answers when grounded on uploaded documents.

This is a portfolio exercise applying a QA workflow (test design, bug reporting, API testing,
automation basics, AI-native QA) to a real open-source RAG application.

## 2. System Under Test

Repo: `rag-chatbot` (`rag_chatbot/` package).

- **UI**: Gradio Blocks app (`rag_chatbot/ui/ui.py`), served at `http://0.0.0.0:7860`.
- **Backend services it talks to**:
  - Ollama HTTP API (`/api/tags`, `/api/pull`, `/api/generate`, `/api/chat`) — local LLM + pull model.
  - OpenAI API — only if model name is `gpt-3.5-turbo` / `gpt-4` / `gpt-4o` / `gpt-4-turbo`.
  - Chroma (embedded, on-disk under `data/chroma`).
  - HuggingFace embedding + reranker models (downloaded to `data/huggingface`).
- **Core pipeline**: `LocalRAGPipeline` → `LocalDataIngestion` → `LocalRetriever` /
  `TwoStageRetriever` → `LocalChatEngine`.

## 3. Features Under Test (in scope)

| # | Feature | Key files |
|---|---|---|
| F1 | Model selection & pulling (Ollama) | `ui.py`, `core/model/model.py` |
| F2 | Document upload & ingestion (PDF/TXT/CSV) | `ui.py`, `core/ingestion/ingestion.py` |
| F3 | Chat — "chat" mode (with history) vs "QA" mode (stateless) | `pipeline.py`, `core/engine/engine.py` |
| F4 | Retrieval quality (hybrid BM25+vector, fusion, rerank, router) | `core/engine/retriever.py` |
| F5 | Language switch (vi / eng) & system prompt | `pipeline.py`, `core/prompt/*` |
| F6 | Session controls: Undo / Clear / Reset | `ui.py` |
| F7 | Logging/Output tab | `logger.py`, `ui.py` |
| F8 | Docker vs local host path handling | `__main__.py`, `ui.py` |

**Out of scope**: Kaggle notebook flow, Ngrok tunneling, `eval/` QA-generation quality itself
(covered separately under AI-native QA), OpenAI billing/quota behavior.

## 4. Test Types & Approach

- **Functional testing** — verify each feature above against expected behavior (happy path).
- **Negative / boundary testing** — empty input, no model selected, unreachable Ollama, corrupt
  PDF, oversized file, duplicate upload, non-ASCII / non-Latin text.
- **Exploratory testing** — time-boxed charter sessions clicking through the UI off-script,
  looking for state desync between Gradio components (a known risk area given the number of
  chained `.then()` event handlers in `ui.py`).
- **Regression testing** — re-run the functional suite after any change to `ingestion.py`,
  `retriever.py`, or `ui.py` event wiring, since these have the most cross-component coupling.
- **API testing** — Ollama REST endpoints directly via Postman, independent of the Gradio layer,
  to isolate UI bugs from backend bugs.
- **Automation** — Playwright smoke tests for the highest-value UI flows (send message validation,
  upload, language switch, error banners) to catch regressions cheaply.
- **AI-native QA** — treat the RAG answer itself as a test artifact: build a small golden QA set,
  check retrieval hit-rate and answer groundedness (no hallucinated facts not present in the
  source doc), and re-run it as a "prompt regression" check when prompts/retriever settings change.

## 5. Test Environment

- OS: Windows 11 (dev), Docker Desktop available for Linux-container parity testing.
- Python 3.11+, managed via `uv`.
- Ollama: not installed on this dev machine → flagged as an environment gap; tests requiring a
  live LLM either run via `docker compose up` or are marked **BLOCKED (no Ollama)** in the test
  case sheet with a manual/API-level fallback.
- Sample documents: small clean PDF, a scanned/image-only PDF (no extractable text), a PDF with
  non-Latin (e.g. Japanese) content, an empty PDF, a `.csv` and `.txt` file.

## 6. Entry / Exit Criteria

- **Entry**: app installable via `uv sync --locked` or `docker compose up --build`.
- **Exit**: all P0/P1 test cases executed at least once (pass, fail, or blocked-with-reason
  recorded); all findings filed as bug reports with repro steps.

## 7. Key Risk Areas (why these get extra attention)

1. **Path handling assumes POSIX (`"/"`) everywhere** (`ingestion.py` splits file names on `/`),
   but the app is documented to run locally on Windows too — likely to break file naming on
   native Windows runs (see bug report).
2. **No error handling around outbound HTTP calls** to Ollama (`model.py`, `pipeline.py` pull/check
   methods) — an unreachable Ollama server likely surfaces as an unhandled exception/stack trace
   in the Gradio callback instead of a user-facing message.
3. **Heavy event chaining in `ui.py`** (`.then()` chains, `documents.change` re-triggering on
   reset) — risk of duplicate ingestion calls or stale state across tabs.
4. **`_filter_text` regex allow-list** only covers ASCII + Vietnamese Unicode ranges — any other
   language content (CJK, Cyrillic, Thai, Arabic, emoji) is silently stripped during ingestion,
   which directly undermines retrieval quality for non-English/Vietnamese PDFs.

## 8. Tools

Jira/Notion (test case + bug tracking, simulated here as markdown/CSV), Postman (API testing),
Playwright (UI automation), basic SQL not applicable (no relational DB in this project — noted as
a gap vs. the JD's SQL nice-to-have; Chroma is the closest "data layer" and is queried via its
Python API, not SQL).

## 9. Deliverables (this exercise)

- `qa/test-plan/test-plan.md` (this file)
- `qa/test-cases/test-cases.csv`
- `qa/bug-reports/*.md`
- `qa/postman/rag-chatbot-ollama.postman_collection.json`
- `qa/automation/*.spec.ts`
- `qa/ai-eval/*`
