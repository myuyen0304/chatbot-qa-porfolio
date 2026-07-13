# BUG-07 — Selecting an OpenAI model with no `OPENAI_API_KEY` set crashes chat with an unhandled `AuthenticationError`

- **Status**: Open
- **Severity**: Medium (undocumented/hidden path — requires typing a custom
  value not in the visible dropdown list — but a real unhandled crash once
  triggered, and inconsistent with how the sibling GLM path is guarded)
- **Priority**: P2
- **Component**: `rag_chatbot/core/model/model.py`, `rag_chatbot/pipeline.py`,
  `rag_chatbot/ui/ui.py`
- **Found by**: Live UI exploratory testing (manual) — typed a custom model
  name not offered by the dropdown, then confirmed root cause via code
  review of the `model` → `pipeline` → `query` call chain.

## Summary

`model.py` defines an OpenAI whitelist:

```python
OPENAI_MODELS = ["gpt-3.5-turbo", "gpt-4", "gpt-4o", "gpt-4-turbo"]
CLOUD_MODELS = OPENAI_MODELS + GLM_MODELS
```

but the "Choose Model" dropdown in `ui.py` only lists the Ollama model and
the `glm-4.5*` family — none of `OPENAI_MODELS` appear in `choices=[...]`.
The dropdown is `allow_custom_value=True`, though, so typing `gpt-4` by hand
is accepted and matches the whitelist anyway.

For the GLM path, a missing key is checked explicitly and fails fast with a
clear message:

```python
elif model_name in GLM_MODELS:
    api_key = os.environ.get("GLM_API_KEY")
    if not api_key:
        raise ValueError("GLM_API_KEY environment variable is not set")
```

The OpenAI path has no equivalent check:

```python
if model_name in OPENAI_MODELS:
    return OpenAI(model=model_name, temperature=setting.ollama.temperature)
```

Constructing `OpenAI(...)` here doesn't call the network, so nothing fails
yet at model-selection time. The missing-key error only surfaces later, deep
inside the openai SDK, the first time a chat message is actually sent:

`model` dropdown `.change()` → `_get_confirm_pull_model()` (passes because
`gpt-4 in CLOUD_MODELS`) → `_change_model()` → `pipeline.set_model()` (just
builds the `OpenAI` object, no call yet) → user sends a message →
`_get_respone()` → `pipeline.query()` → `self._query_engine.stream_chat(...)`
→ openai client's `chat.completions.create(...)` → raises
`openai.AuthenticationError`. Nothing in this entire chain has a
`try/except`, so it propagates as a raw traceback instead of a UI-level
error.

## Steps to Reproduce

1. Make sure `OPENAI_API_KEY` is not set (not in `.env`, not in the
   environment).
2. Launch the app: `uv run python -m rag_chatbot --host localhost`.
3. In "Choose Model:", type a custom value `gpt-4` (not in the visible
   choices list, but accepted because of `allow_custom_value=True`) and
   confirm.
4. Send any chat message.

## Expected

A clear, user-facing error before or instead of the crash — e.g. a
`gr.Warning`/`gr.Error` such as *"OPENAI_API_KEY is not set — please
configure your API key first"*, mirroring the `ValueError` the GLM path
already raises for the same class of problem (missing key).

## Actual

An unhandled `openai.AuthenticationError` (HTTP 401) is raised from inside
the openai SDK when the chat request is sent, with nothing in the call chain
catching it:

```
File "...\openai\_base_client.py", line 1047, in request
    raise self._make_status_error_from_response(err.response) from None
openai.AuthenticationError: Error code: 401 - {'error': {'message': "You
didn't provide an API key. ...
```

The raw traceback lands in the terminal/log instead of a message the user
can act on, and the chat UI is left in whatever state Gradio defaults to on
an unhandled exception in an event handler.

## Suggested Fix

Give the OpenAI path the same up-front guard the GLM path already has —
check `os.environ.get("OPENAI_API_KEY")` before constructing the `OpenAI`
LLM and raise/surface a clear error immediately, instead of only failing
once a chat message triggers the real network call. As a second layer,
wrap the actual call site (`pipeline.query()` / `_get_respone()`) in a
`try/except` for `openai.AuthenticationError` / `openai.APIError` and
surface it via `gr.Warning`/`gr.Error`, consistent with the fix suggested in
[BUG-01](BUG-01-unhandled-ollama-connection-error.md) for the Ollama path.

Separately worth a product decision: `gpt-4`/etc. aren't in the dropdown's
visible choices and OpenAI isn't mentioned anywhere in `README.md` — if the
OpenAI path isn't actually meant to be supported yet, it's currently
reachable anyway purely because `allow_custom_value=True` doesn't restrict
input to the advertised choices.

## Suggested Regression Test

Repro script calling `LocalRAGModel.set(model_name="gpt-4")` then attempting
a chat call with `OPENAI_API_KEY` unset, asserting the app raises/surfaces a
handled, user-facing error rather than an unhandled `openai.AuthenticationError`
propagating out of the call chain.

## Relationship to BUG-01

Same root issue *class* as [BUG-01](BUG-01-unhandled-ollama-connection-error.md)
— an outbound LLM API call with no error handling reaches all the way to the
UI layer with no user-facing message — but a different trigger (missing
OpenAI API key vs. unreachable Ollama server) and a different code path
(cloud API call vs. local Ollama HTTP call). Kept as a separate report
because the root cause location and trigger condition differ, even though
the suggested fix follows the same philosophy: guard the call, surface the
failure via `gr.Warning`/`gr.Error`.
