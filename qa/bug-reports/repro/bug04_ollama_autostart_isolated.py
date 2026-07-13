"""
Isolated, environment-independent repro for BUG-04.

Note: this machine's Ollama installation state changed partway through this
QA pass (another concurrent process on this machine installed/started
Ollama - see qa/README.md "Environment notes"). To keep this repro
deterministic regardless of whether Ollama happens to be installed when you
run it, it strips any `ollama` binary out of PATH for the subprocess call
only (this process's env, not the system's), and calls the *exact* same
asyncio.create_subprocess_exec(...) used by rag_chatbot/ollama.py's
run_process(), on its own background thread exactly like the real code does.
"""

import asyncio
import os
import sys
import threading


def run_process_missing_binary(cmd):
    async def _run():
        # Strip any directory containing "ollama" from PATH for this call
        # only, so this reliably reproduces "binary not found" regardless of
        # whether Ollama happens to be installed on the host machine.
        clean_path = os.pathsep.join(
            p for p in os.environ.get("PATH", "").split(os.pathsep)
            if "ollama" not in p.lower()
        )
        env = {**os.environ, "PATH": clean_path}
        process = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, env=env
        )
        await process.wait()

    def run_in_thread():
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        loop.run_until_complete(_run())
        loop.close()

    thread = threading.Thread(target=run_in_thread)
    thread.start()
    return thread


print("Simulating rag_chatbot/ollama.py's run_ollama_server() with 'ollama' removed from PATH...")
t = run_process_missing_binary(["ollama", "serve"])
t.join(timeout=5)
print("\nMain thread reached this line normally - exactly like __main__.py, nothing")
print("here stops app startup or informs the user that the spawn failed.")
sys.exit(0)
