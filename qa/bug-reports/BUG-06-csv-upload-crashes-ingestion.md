# BUG-06 — Uploading a `.csv` file (an explicitly advertised file type) crashes ingestion

- **Status**: Open — confirmed by direct repro against the real `fitz` (PyMuPDF)
  dependency used by the app
- **Verified live**: 2026-07-13, by Uyen — see "Live Verification" section
  below
- **Severity**: High (advertised feature is completely broken, unhandled crash)
- **Priority**: P1
- **Component**: `rag_chatbot/core/ingestion/ingestion.py` (`store_nodes`),
  `rag_chatbot/ui/ui.py` (`documents = gr.Files(..., file_types=[".txt", ".pdf", ".csv"])`)

## Summary

The UI explicitly advertises `.csv` as a supported upload type in three
places in `ui.py` (`gr.Files`, `gr.UploadButton`, `MultimodalTextbox`
`file_types=[".txt", ".pdf", ".csv"]`). But `LocalDataIngestion.store_nodes()`
unconditionally does:

```python
document = fitz.open(input_file)
```

PyMuPDF (`fitz`) can open plain `.txt` files (verified — it treats them as a
simple text document), **but raises on `.csv`** since it isn't one of its
supported formats. There's no `try/except` around this call.

## Steps to Reproduce

```
python -c "
import fitz
fitz.open('sample.csv')
"
```
with any real `.csv` file, e.g.:
```csv
name,age,city
Alice,30,NYC
Bob,25,LA
```

Result:
```
fitz.FileDataError: Failed to open file 'sample.csv'.
```

In the app: upload a `.csv` file via "Add Documents" → `documents.change` →
`_processing_document` → `pipeline.store_nodes` → `ingestion.store_nodes` →
raises `fitz.FileDataError`, unhandled, out of the Gradio callback.

(For contrast, `.txt` uploads through this same code path work fine — `fitz`
does support plain text — so this is specifically a `.csv` regression, not a
"non-PDF in general" issue.)

## Expected

Either:
- `.csv` files are parsed with a CSV-aware reader (e.g. pandas / Python's
  `csv` module, turning rows into text) before/instead of `fitz.open`, or
- `.csv` is removed from the advertised `file_types` lists in `ui.py` until
  support exists.

## Actual

Any `.csv` upload crashes ingestion with an unhandled `fitz.FileDataError`,
surfaced to the user as a raw error instead of a graceful message — despite
the UI inviting exactly this file type.

## Live Verification (2026-07-13)

Uploaded a real `sample.csv` through the running app's "Add Documents"
widget. Got an unhandled traceback matching the exact call chain predicted
above:

```
ui.py:214, in _processing_document
    self._pipeline.store_nodes(input_files=document)
pipeline.py:89, in store_nodes
    self._ingestion.store_nodes(input_files=input_files)
ingestion.py:55, in store_nodes
    document = fitz.open(input_file)
pymupdf.FileDataError: Failed to open file '...\sample.csv'.
```

Confirms the crash reproduces through the real UI upload path, not just the
isolated `fitz.open()` repro command.

## Suggested Fix

Branch on file extension in `store_nodes()`: use `fitz.open()` for
`.pdf`/`.txt`, and a dedicated CSV parser (llama-index has
`llama_index.readers.file.PagedCSVReader` / `CSVReader`, or a simple
`pandas.read_csv` → text) for `.csv`. Add a `try/except` around parsing so a
single bad file surfaces a `gr.Warning` instead of crashing the whole upload
batch.

## Suggested Regression Test

Unit test: call `LocalDataIngestion.store_nodes(["sample.csv"], embed_nodes=False)`
with a real small CSV fixture and assert it returns non-empty nodes instead of
raising.
