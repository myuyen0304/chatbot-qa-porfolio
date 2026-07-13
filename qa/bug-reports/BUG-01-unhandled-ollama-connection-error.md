# BUG-01 — Unreachable Ollama server crashes UI callbacks with an unhandled exception

- **Status**: Open
- **Severity**: High (breaks core "choose model" flow with no actionable message)
- **Priority**: P1
- **Component**: `rag_chatbot/core/model/model.py`, `rag_chatbot/pipeline.py`, `rag_chatbot/ui/ui.py`
- **Found by**: Code review + isolated repro script
  (`qa/bug-reports/repro/bug01_unhandled_ollama_connection_error.py`)
- **Environment**: Any environment where the Ollama server at
  `http://{host}:11434` is not reachable (e.g. Ollama not installed, service
  crashed, wrong `--host` passed, firewall blocking the port). This dev
  machine now has Ollama installed and running on port 11434, so this is no
  longer the default state — reproducing the bug here requires deliberately
  pointing at a closed port or stopping the Ollama service (see repro script
  for exact steps).

## Summary

`LocalRAGModel.check_model_exist()` does:

```python
data = requests.get(f"http://{host}:{setting.ollama.port}/api/tags").json()
```

with no timeout and no `try/except`. It is called synchronously from the
Gradio event chain:

`model` dropdown `.change()` → `_get_confirm_pull_model()` → `pipeline.check_exist()`
→ `LocalRAGModel.check_model_exist()`.

The same lack of error handling applies to `LocalRAGModel.pull()` /
`pipeline.pull_model()` (`_pull_model` handler) and effectively to every
outbound Ollama call in the file.

## Steps to Reproduce

1. Ensure no process is listening on `localhost:11434` — on a machine with
   Ollama already installed and running (this dev machine's current state),
   this means deliberately stopping the Ollama service or pointing the
   repro at a closed port instead.
2. Launch the app and open the "Choose Model" dropdown, type/select any model
   name to trigger `.change()`.
3. Observe the app's behavior — either a raw traceback in the console /
   "Output" log tab, or a generic unhelpful error surfaced by Gradio, instead
   of a clear message.

Minimal repro (no app needed) — run:
```
uv run python qa/bug-reports/repro/bug01_unhandled_ollama_connection_error.py
```
Confirms `requests.get(...)` raises `requests.exceptions.ConnectionError`
with nothing catching it anywhere in the call chain.

## Expected

A user-facing message such as *"Can't reach Ollama at localhost:11434 — make
sure it's running"* (e.g. via `gr.Warning(...)`, matching the existing pattern
used elsewhere in `ui.py` for other failure states), and the UI remains usable
(dropdown resets, no dangling loading state).

## Actual

An unhandled `requests.exceptions.ConnectionError` (or `requests.Timeout` —
note there's also no timeout set, so a hanging Ollama instance would block the
callback indefinitely instead of failing fast) propagates up through
`pipeline.py` into the Gradio event handler.

## Suggested Fix

Wrap the Ollama HTTP calls in `model.py` (`check_model_exist`, `pull`) with a
`try/except requests.exceptions.RequestException`, add a `timeout=`, and
surface a `gr.Warning`/`gr.Error` from the `ui.py` handlers instead of letting
the exception bubble up raw. Same treatment recommended for
`is_port_open`/`run_ollama_server` startup path in `ollama.py`, which also has
no way to inform the user if `ollama serve` fails to start (e.g. binary not on
PATH) — this dev machine previously hit exactly that case (`ollama: command
not found`) before Ollama was installed here; the code path is unchanged and
still unguarded.

## Suggested Regression Test

API-level test (see Postman collection) hitting `/api/tags` against a closed
port and asserting the app layer converts the transport error into a
structured error the UI can render, rather than an unhandled exception.
