
"""
Repro for BUG-02: no error handling around Ollama HTTP calls.

Source: rag_chatbot/core/model/model.py, LocalRAGModel.check_model_exist()
    data = requests.get(f"http://{host}:{setting.ollama.port}/api/tags").json()

This is called synchronously from the Gradio callback chain
(ui.py: model.change -> _get_confirm_pull_model -> pipeline.check_exist ->
LocalRAGModel.check_model_exist) with zero try/except anywhere in the chain.

This script reproduces the exact call pattern against a host with nothing
listening on the Ollama port (simulates "Ollama not installed/running").

Note: this machine now has Ollama installed and running on port 11434, so
running this script as-is will NOT reproduce the bug (the request succeeds).
The underlying code (rag_chatbot/core/model/model.py, no try/except, no
timeout) is unchanged and still verified by static read of the source — only
the precondition ("Ollama unreachable") no longer matches this machine's
current state. To actually trigger the exception here, point `port` below at
a closed port instead of the real Ollama port, or stop the Ollama service.
"""

import requests

host = "localhost"
port = 11434  # setting.ollama.port default

url = f"http://{host}:{port}/api/tags"
print(f"Simulating LocalRAGModel.check_model_exist() call to: {url}")
try:
    data = requests.get(url, timeout=3).json()
    print("Unexpected success:", data)
except requests.exceptions.ConnectionError as e:
    print()
    print("BUG CONFIRMED: raises an unhandled requests.exceptions.ConnectionError.")
    print("No try/except exists in model.py, pipeline.py, or ui.py around this call,")
    print("so in the real app this exception propagates out of the Gradio event")
    print("handler. Depending on Gradio's error surfacing this shows the user a raw")
    print("traceback / generic 'Error' toast instead of a clear 'Cannot reach Ollama")
    print("at <host>:<port> - is it running?' message.")
    print()
    print("Original exception:", repr(e)[:200], "...")
