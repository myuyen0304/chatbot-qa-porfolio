# BUG-04 — App silently continues if auto-starting `ollama serve` fails (e.g. Ollama not installed)

- **Status**: Open — **confirmed by actually running the app**, not just code review
- **Severity**: Critical (root cause of a broken first-run experience with zero
  diagnostic to the user)
- **Priority**: P0
- **Component**: `rag_chatbot/ollama.py` (`run_ollama_server`), `rag_chatbot/__main__.py`

## Summary

On startup, `__main__.py` does:

```python
if args.host != "host.docker.internal":
    port_number = 11434
    if not is_port_open(port_number):
        run_ollama_server()
```

`run_ollama_server()` spawns a **daemonless background thread** that tries to
`asyncio.create_subprocess_exec("ollama", "serve")`. If the `ollama` binary
isn't on `PATH` (this dev machine's actual state — confirmed
`ollama: command not found` earlier), this raises `FileNotFoundError` inside
that thread. There is no `try/except` anywhere in the call chain, and the
main thread never checks whether the spawn actually succeeded — execution
continues straight into building `LocalRAGPipeline` and launching the Gradio
UI as if Ollama were now running.

## Steps to Reproduce (actually executed)

Environment at time of capture: this machine, `ollama` not installed/not on
PATH.

```
uv run --python 3.11 python -m rag_chatbot --host localhost
```

Observed console output (captured verbatim during this QA pass):

```
>>> starting ollama serve
Exception in thread Thread-2 (run_async_in_thread):
Traceback (most recent call last):
  ...
  File "rag_chatbot\ollama.py", line 9, in run_process
    process = await asyncio.create_subprocess_exec(...)
  ...
FileNotFoundError: [WinError 2] The system cannot find the file specified
```

The app does **not** stop, does **not** warn the user, and proceeds to
initialize the RAG pipeline / launch Gradio normally, as if nothing went
wrong.

**Environment-drift note**: partway through this QA pass, Ollama became
installed on this machine (a separate, concurrent process was observed
modifying this same working tree to add GLM cloud-model support — see
`qa/README.md`). `qa/bug-reports/repro/bug04_ollama_autostart_isolated.py`
was written to reproduce this deterministically regardless of host state (it
strips any `ollama`-named directory from `PATH` for the subprocess call
only), but on a second pass it no longer reproduced — Windows resolved
`ollama` via an App Execution Alias in `...\WindowsApps` (a generically-named
directory the path-substring filter doesn't catch), independent of the
regular `PATH` entries the script controls. That's a Windows-specific
resolution quirk, not evidence the underlying code defect is fixed: the
`asyncio.create_subprocess_exec(...)` call in `ollama.py` still has no
`try/except` around it, so any environment where the spawn genuinely fails
(binary truly absent, permissions error, etc.) hits this exact unhandled
path. The original traceback above is preserved as primary evidence since it
was captured directly, not reconstructed.

## Expected

If the app is responsible for auto-starting Ollama, a failure to do so should
be treated as a startup-blocking condition (or at minimum a loud, actionable
warning printed *and* surfaced in the UI's status), e.g.:
`"Could not start 'ollama serve' automatically (binary not found on PATH).
Install Ollama or start it manually, then reload."`

## Actual

- The only signal is a raw Python traceback dumped to stderr from an
  unrelated background thread — easy to miss, especially once the console
  fills with subsequent (unrelated) HuggingFace download logs.
- The app happily proceeds to serve the Gradio UI on port 7860.
- Every subsequent model-related action then fails with **BUG-01**'s
  unhandled `ConnectionError`, with no link back to the real root cause (this
  startup failure). A user would have no idea *why* the app is broken.
- This is a very plausible real-world first-run scenario: anyone who installs
  the Python deps (`uv sync`) but hasn't separately installed the Ollama
  binary yet hits this exact path.

## Suggested Fix

- Await the subprocess launch (or use `subprocess.Popen` synchronously with a
  short readiness poll) instead of fire-and-forget threading, so failures are
  observable on the main thread.
- Catch `FileNotFoundError` specifically and print/raise a clear message
  ("Ollama binary not found — is it installed and on PATH?").
- Consider failing fast (`sys.exit(1)`) rather than launching a UI that is
  guaranteed to be non-functional for every Ollama-backed feature.

## Suggested Regression Test

Integration test: run `run_ollama_server()` with `PATH` temporarily stripped
of any `ollama` binary and assert the function raises/reports a handled,
descriptive error rather than an unhandled thread exception.
