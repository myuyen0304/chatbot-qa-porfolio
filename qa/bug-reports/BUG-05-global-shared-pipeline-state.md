# BUG-05 — Backend pipeline state is a single global singleton, not scoped per browser session/user

- **Status**: Open — **found via Playwright automation** (test-order-dependent
  flakiness led to the discovery), then confirmed via code review
- **Severity**: Critical for any multi-user deployment (silently breaks
  isolation between concurrent users); Low impact for genuinely single-user
  local use
- **Priority**: P1
- **Component**: `rag_chatbot/__main__.py`, `rag_chatbot/pipeline.py`,
  `rag_chatbot/ui/ui.py`

## Summary

`__main__.py` creates exactly **one** `LocalRAGPipeline` instance and one
`LocalChatbotUI` instance for the whole process:

```python
pipeline = LocalRAGPipeline(host=args.host)
ui = LocalChatbotUI(pipeline=pipeline, ...)
ui.build().launch(...)
```

Every Gradio event handler in `ui.py` is a bound method that closes over this
*same* `self._pipeline` object. Gradio, however, serves all connected
browser tabs/users from the same running server process. Aside from the tiny
`sidebar_state = gr.State(True)` (UI-only, per-session), none of the actual
application state — selected model (`_model_name`), ingested documents
(`_ingestion._node_store`), chat engine/memory (`_query_engine`), system
prompt, language — is wrapped in Gradio's per-session `gr.State`. It all
lives on the one shared `LocalRAGPipeline` instance.

## How it was found

While writing Playwright regression tests (`qa/automation/tests/chat-validation.spec.ts`),
TC-021 ("empty message guard") was updated to first select model `gpt-4` so
it could be tested in isolation from TC-020 ("no model selected guard").
Once both tests ran in the same suite run (fresh **browser page** per test,
but against the **same running app process**), TC-020 started failing
intermittently — it expected `pipeline.get_model_name()` to be empty, but it
came back as `"gpt-4"`, left over from the *other test's* "browser session".
Two Playwright tests, each with a brand-new browser context (no cookies, no
shared storage), were still able to observe and mutate each other's
"selected model" — proving the state isn't session-scoped at all.

## Steps to Reproduce

1. Start the app.
2. Open two separate browser windows/profiles (or two Playwright test
   contexts) pointed at the same running instance.
3. In window A, select a model (e.g. type `gpt-4` in "Choose Model:").
4. In window B (fresh page, never touched the model dropdown), send a
   message.

## Expected

Window B should still show *"You need to choose LLM model first!"* since
that specific browser session never selected a model.

## Actual

Window B inherits window A's model choice (and, by the same mechanism, would
inherit/overwrite window A's uploaded documents, chat history engine, and
language/system prompt too — anything read from `self._pipeline`). Two
concurrent users of the same deployment can silently clobber each other's
session: one user's uploaded confidential PDF becomes queryable by another
user's browser tab; one user changing "language" or the system prompt affects
everyone.

## Suggested Fix

Move per-session mutable state into Gradio's `gr.State` (one `LocalRAGPipeline`
- or its mutable fields - per browser session, threaded through the event
handler `inputs`/`outputs` like `sidebar_state` already is), instead of a
single object shared by the whole process. At minimum this needs to cover:
selected model, ingested documents/node store, query engine instance,
language, and system prompt.

## Suggested Regression Test

Two-session Playwright test: open two independent browser contexts against
the same running server, set state distinctly in each (different model /
different uploaded doc), and assert neither context observes the other's
state. (This is a stronger version of what accidentally surfaced this bug —
worth keeping as a permanent regression test once fixed.)
