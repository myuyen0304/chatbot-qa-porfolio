# BUG-03 — `LocalVectorStore` is an unfinished stub; no document persistence despite Chroma being configured/advertised

- **Status**: Open
- **Severity**: Medium (functional gap — contradicts config surface & deps,
  not a crash, but silently defeats an entire configured subsystem)
- **Priority**: P2
- **Component**: `rag_chatbot/core/vector_store/vector_store.py`
- **Found by**: Code review (static — confirmed via grep, no repro script
  needed since the evidence is the source itself)
- **Verified live**: 2026-07-13, by Uyen — see "Live Verification" section
  below

## Summary

The project declares `llama-index-vector-stores-chroma` as a dependency and
ships a full `StorageSettings` config block (`persist_dir_chroma`,
`persist_dir_storage`, `collection_name`, `port`) implying documents/vectors
are persisted to a Chroma store on disk (or via a Chroma server). In practice,
`LocalVectorStore` is an unfinished stub:

```python
class LocalVectorStore:
    def __init__(self, host=..., setting=None) -> None:
        # TODO
        # CHROMA VECTOR STORE
        self._setting = setting or RAGSettings()

    def get_index(self, nodes):
        if len(nodes) == 0:
            return None
        index = VectorStoreIndex(nodes=nodes)
        return index
```

It never touches Chroma, never reads `self._setting.storage.*`, and
`get_index()` is **never called anywhere in the codebase** (confirmed via
`grep -rn "_vector_store\|get_index" rag_chatbot/` — the only hits are the
import and the unused instantiation in `pipeline.py`).

The actual retrieval path (`core/engine/retriever.py`,
`LocalRetriever.get_retrievers`) builds its own **in-memory**
`VectorStoreIndex(nodes=nodes)` directly, independent of `LocalVectorStore`
entirely.

## Steps to Reproduce

1. Static: `grep -rn "_vector_store\|get_index" rag_chatbot/` — shows
   `LocalVectorStore` is constructed in `pipeline.py` and never used again.
2. Functional: upload a document, chat with it successfully, then restart the
   process (`Ctrl+C`, relaunch `uv run python -m rag_chatbot`). Ask a question
   that depends on the previously uploaded document.

## Expected

Given `StorageSettings.persist_dir_chroma = "data/chroma"` exists and Chroma
is a listed dependency, a reasonable user expectation (reinforced by the
presence of `data/chroma` in `.gitignore` and the settings model) is that
ingested documents/embeddings persist across restarts, or at minimum that the
config accurately reflects real (non-)persistence.

## Actual

All ingested nodes live only in `LocalDataIngestion._node_store`, an in-memory
Python dict on the running process. Restarting the app loses all uploaded
documents and embeddings — the user must re-upload and re-embed everything.
`data/chroma` is never written to.

## Live Verification (2026-07-13)

Reproduced the functional repro end-to-end against the running app:

1. Uploaded `rag-paper.pdf`, waited for ingestion/embedding to finish, then
   asked "hello bạn có thể đọc document ko" — got a response citing real
   paper content (specific citation numbers `[64]`–`[180]`, correct topic
   list), confirming ingestion worked before restart.
2. Stopped the app (`Ctrl+C`) and relaunched it (no re-upload).
3. Asked the exact same question again. Two signals confirmed the bug:
   - Had to re-select the model — the "choose a model first" prompt
     reappeared, showing `_model_name` didn't survive the restart either.
   - The chat response was generic ("I can read TXT/PDF/PPT/XLS files,
     upload something and I'll summarize it...") instead of referencing
     `rag-paper.pdf`'s content — confirming the ingested document/nodes did
     not survive the restart, even though the file name was still visible
     in the (client-side only) upload widget.

## Suggested Fix

Either:
- Finish `LocalVectorStore` — wrap `ChromaVectorStore` +
  `StorageContext.from_defaults(vector_store=...)`, persist to
  `setting.storage.persist_dir_chroma`, and wire it into
  `LocalRetriever.get_retrievers` instead of the ad-hoc in-memory
  `VectorStoreIndex`; or
- If in-memory-only is intentional for this project's scope, remove the dead
  `LocalVectorStore`/`StorageSettings`/Chroma dependency (or clearly document
  "documents are not persisted between restarts" in the README) so the config
  surface doesn't imply a capability that doesn't exist.

## Suggested Regression Test

Integration test: ingest a doc, tear down and reconstruct the pipeline
objects (simulating a restart) without re-calling `store_nodes`, and assert
whether retrieval still works — documents current behavior either way and
catches accidental regressions once persistence is implemented.
