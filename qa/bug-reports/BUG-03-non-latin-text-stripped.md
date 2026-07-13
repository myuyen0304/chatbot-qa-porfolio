# BUG-03 — `_filter_text` silently deletes all non-Latin/non-Vietnamese content during ingestion

- **Status**: Open
- **Severity**: Critical (silent data loss → retrieval/answers for affected
  documents are built on empty/near-empty context, no error or warning shown)
- **Priority**: P0
- **Component**: `rag_chatbot/core/ingestion/ingestion.py` (`_filter_text`)
- **Found by**: Code review + isolated repro script
  (`qa/bug-reports/repro/bug03_filter_text_strips_non_latin.py`)

## Summary

`_filter_text()` uses an *allow-list* regex to "clean" extracted PDF text:

```python
pattern = r'[a-zA-Z0-9 À-ưẠ-ỹ`~!@#$%^&*()_\-+=\[\]{}|\\;:\'",.<>/?]+'
```

This keeps only ASCII letters/digits, a couple of Vietnamese Unicode ranges,
and a fixed punctuation set. Every character outside those ranges — including
**all of CJK (Chinese/Japanese/Korean), Cyrillic, Thai, Arabic, Greek, and
emoji** — is removed, with no logging, warning, or fallback.

## Steps to Reproduce

Run:
```
python qa/bug-reports/repro/bug03_filter_text_strips_non_latin.py
```

Sample results (`filter_text(...)` applied to one sentence per language):

| Language | Input | Output after `_filter_text` |
|---|---|---|
| English | `Revenue grew 12% in Q3, 2024.` | `Revenue grew 12% in Q3, 2024.` (unaffected) |
| Vietnamese | `Doanh thu tăng 12% trong quý 3.` | unaffected |
| Japanese | `第3四半期の売上は12%増加しました。` | `'3 12%'` — all Kanji/Kana deleted |
| Chinese (Simplified) | `第三季度收入增长了12%。` | `'12%'` — **all text deleted**, only the number survives |
| Korean | `3분기 매출이 12% 증가했습니다.` | `'3 12% .'` — all Hangul deleted |
| Russian | `Выручка выросла на 12% в третьем квартале.` | `'12% .'` — all Cyrillic deleted |
| Thai | `รายได้เพิ่มขึ้น 12% ในไตรมาสที่ 3` | `'12% 3'` — all Thai script deleted |

For a real PDF written in one of these languages, this means the ingested
`Document` text is reduced to whatever stray digits/punctuation happen to
appear — effectively empty content gets chunked and embedded, and the
retriever will never surface anything meaningful for it. No error, warning,
or log entry indicates this happened; from the user's point of view the
document "uploaded successfully."

## Expected

Either:
- Ingested text preserves all Unicode letters (e.g. filter using `\w`/Unicode
  category checks such as `str.isalnum()` rather than a hard-coded script
  allow-list), or
- If non-Latin scripts are genuinely unsupported, the app should detect and
  warn the user (e.g. "This document appears to contain unsupported
  characters and may not be searchable") rather than silently gutting the
  content.

## Actual

Content in any script outside `[a-zA-Z0-9]` + the two Vietnamese Unicode
ranges is deleted with no signal to the user. README explicitly advertises
*"Chat with multiple languages (Coming soon)"* — this regex is the concrete
blocker, and since it fails silently it would be very easy to ship "multi-
language support" that actually returns empty/garbage context for most
non-English/Vietnamese input.

## Suggested Fix

Replace the allow-list regex with a much narrower *deny-list* (only strip
known-noise characters — control characters, PDF extraction artifacts) or
Unicode-category-aware filtering, and add a test per target language once
"multiple languages" ships. At minimum, log a warning when filtering removes
a large fraction of the original text length.

## Suggested Regression Test

Golden-text test: for each supported language, ingest a short known PDF/text
and assert the ingested node text retains a minimum percentage of the
original character count (catches any future over-aggressive filtering).
