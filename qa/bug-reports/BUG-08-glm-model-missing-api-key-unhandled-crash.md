# BUG-08 — Selecting a GLM model with no `GLM_API_KEY` set crashes the model-selection callback with an unhandled `ValueError`

- **Status**: Open
- **Severity**: Medium (only affects a documented cloud-model path that
  requires deliberately missing configuration, but a real unhandled crash
  once triggered, and the detection logic is *already correct* — it's only
  the surfacing that's missing)
- **Priority**: P2
- **Component**: `rag_chatbot/core/model/model.py`, `rag_chatbot/ui/ui.py`
- **Found by**: Code review, prompted by comparing GLM's guard against
  [BUG-07](BUG-07-openai-model-missing-api-key-unhandled-crash.md)'s missing
  one for OpenAI — confirmed via reading `model.py`/`ui.py` call chain and
  checking the dev environment has no `GLM_API_KEY` configured.

## Summary

Unlike the OpenAI path ([BUG-07](BUG-07-openai-model-missing-api-key-unhandled-crash.md)),
the GLM path in `model.py` **does** check for a missing key up front:

```python
elif model_name in GLM_MODELS:
    api_key = os.environ.get("GLM_API_KEY")
    if not api_key:
        raise ValueError("GLM_API_KEY environment variable is not set")
```

But this `raise` is not caught anywhere in the call chain that reaches it.
`ui.py`'s `_change_model()` calls `pipeline.set_model()` (which calls
`LocalRAGModel.set(...)` above) with no `try/except`:

```python
def _change_model(self, model: str):
    if model not in [None, ""]:
        self._pipeline.set_model_name(model)
        self._pipeline.set_model()
        self._pipeline.set_engine()
        gr.Info(f"Change model to {model}!")
    return DefaultElement.DEFAULT_STATUS
```

Because GLM models are in `CLOUD_MODELS`, `_get_confirm_pull_model()` routes
straight into `_change_model()` (skipping the Ollama pull/exists check), so
the unhandled `ValueError` fires **synchronously inside the dropdown's
`.change()` event handler** — i.e. the moment the user selects/confirms a
GLM model, before they've typed or sent any message.

Call chain: `model` dropdown `.change()` → `_get_confirm_pull_model()`
(passes because `glm-4.5 in CLOUD_MODELS`) → `_change_model()` →
`pipeline.set_model()` → `LocalRAGModel.set(...)` → raises `ValueError`.

## Steps to Reproduce

1. Make sure `GLM_API_KEY` is not set (not in `.env`, not in the
   environment).
2. Launch the app: `uv run python -m rag_chatbot --host localhost`.
3. In "Choose Model:", select any `glm-4.5*` model (these are in the visible
   dropdown choices, unlike the OpenAI models in BUG-07 — no custom typing
   needed).

## Expected

A clear, user-facing message before the crash — e.g. a `gr.Warning`/
`gr.Error` such as *"GLM_API_KEY is not set — please configure your API key
first"* — surfaced immediately, since the app already correctly detects the
problem at this point. This is arguably a smaller fix than BUG-07's, because
the detection logic doesn't need to be added, only caught and surfaced.

## Actual

An unhandled `ValueError: GLM_API_KEY environment variable is not set`
propagates out of the `model.change()` Gradio event handler the instant a
GLM model is selected — no chat message needs to be sent to trigger it,
unlike BUG-07 where the OpenAI path fails later, only once a message is
sent.

## Suggested Fix

Wrap `pipeline.set_model()` (or `LocalRAGModel.set(...)` itself) in a
`try/except ValueError` inside `_change_model()`, and surface it via
`gr.Warning`/`gr.Error` instead of letting it propagate — the same treatment
suggested for BUG-01 and BUG-07. Since the check itself is already correct
and fires early (a better position than BUG-07's OpenAI path), this fix is
narrower: only the *handling*, not the *detection*, is missing.

## Suggested Regression Test

Repro/Playwright test selecting a `glm-4.5*` model with `GLM_API_KEY` unset,
asserting the app surfaces a handled, user-facing warning naming the missing
key rather than an unhandled `ValueError` propagating out of the model
dropdown's `.change()` handler.

## Relationship to BUG-01 and BUG-07

Same root issue *class* as [BUG-01](BUG-01-unhandled-ollama-connection-error.md)
and [BUG-07](BUG-07-openai-model-missing-api-key-unhandled-crash.md) — an
outbound-call precondition failure with no error handling reaches the UI
layer with no user-facing message — but kept separate because the trigger
point differs in a way worth documenting on its own: GLM's check is
*correct and early* (model-selection time), while OpenAI's is *absent
entirely* (only fails later, at message-send time, deep inside the SDK).
Fixing BUG-08 is strictly about adding a `try/except` around an already-
correct check; fixing BUG-07 requires adding the check itself first.
