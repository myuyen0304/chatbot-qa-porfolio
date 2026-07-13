# AI-native QA — RAG evaluation harness

Treats the RAG pipeline's *retrieval* and *answers* as first-class test
artifacts, on top of the existing `rag_chatbot/eval/` module (which does
LLM-generated QA datasets + LLM-judged faithfulness/relevancy, but needs a
live "teacher" LLM to both build and run). This folder adds two lighter,
narrower layers meant to sit closer to CI:

| Layer | Script | Needs an LLM? | Status in this pass |
|---|---|---|---|
| Retrieval hit-rate | `retrieval_eval.py` | No (embedding model only) | **Run — results below** |
| Answer groundedness / hallucination probe | `prompt_regression.py` | Yes (Ollama or OpenAI) | Written, not executed — no Ollama in this dev environment (see `BUG-04`) |

## Golden set

`golden_qa_set.json` + `sample_doc.txt` — a small, **hand-authored** (not
LLM-generated) fictional company policy doc and 9 questions:
7 in-scope (answer is verifiably in the doc) and 2 out-of-scope (deliberately
*not* answerable from the doc, to probe for hallucination). Hand-authoring
this keeps the eval deterministic and free to run — no LLM needed just to
generate the test data.

## Retrieval eval — actually run, real result

```
uv run --python 3.11 python qa/ai-eval/retrieval_eval.py
```

Deliberately configured to be a *meaningful* test rather than a rubber stamp:
`chunk_size=120` (smaller than the app's default 512) splits the doc into 8
nodes across 9 distinct sections, and `similarity_top_k=2` (small) forces the
retriever to actually rank well instead of just returning "everything."

**Result: 6/7 in-scope hit-rate (85.7%)** — see
`results/retrieval_eval_result.json` for the full run.

### Finding: semantic ambiguity between "policy review" and "performance review"

The one miss, **Q7** ("When is this policy next scheduled to be reviewed?"),
is a genuine retrieval weakness, not a fluke: the doc has both a §5 "Review
Cycle" (the *policy* is reviewed annually, next on 2027-01-01) and a §9
"Performance Review Cadence" (*employees* are reviewed twice a year). Both
chunks are about "review[s]" in an HR-policy register, and at `top_k=2` the
embedding retriever ranked the performance-review chunk over the
policy-review chunk for this query, so the correct answer (`2027-01-01`)
never reached the top-2 context.

This is exactly the kind of near-duplicate/ambiguous-terminology failure
mode that's easy to miss in manual spot-checking (both chunks *look*
relevant to a human skimming) but shows up immediately in a keyword-hit-rate
check. Practical implication for this app: `RetrieverSettings.similarity_top_k`
defaults to 20 (not 2) before rerank, so production traffic is less exposed
to this than this deliberately-tight test — but it demonstrates the harness
does its job, and flags polysemous section headers as a real doc-authoring /
chunking risk worth watching for in real uploaded documents.

## Prompt regression (answer-level) — designed, ready to run

```
uv run --python 3.11 python qa/ai-eval/prompt_regression.py --model llama3.1:8b-instruct-q8_0 --host localhost
```

Drives the real `LocalRAGPipeline.query()` end-to-end (same call path as the
Gradio UI) for every golden question, then applies cheap deterministic
checks — no second "judge" LLM required, unlike `rag_chatbot/eval`'s
faithfulness/relevancy evaluators:

- **In-scope questions**: answer must contain at least one expected keyword
  (e.g. the numbers `"90"`, `"500"`, `"2027"`).
- **Out-of-scope questions**: answer should contain a "decline" phrase
  (`"not mentioned"`, `"don't know"`, etc.) rather than confidently inventing
  an answer — a cheap hallucination tripwire. Explicitly documented as a
  heuristic: a human should still spot-check these two, since a model could
  fabricate an answer that happens not to match any decline phrase.

Not run here because this dev environment has no Ollama installed (the
harness even hit that exact gap live — see `BUG-04-silent-ollama-autostart-failure.md`).
Once Ollama (or an OpenAI key) is available, this becomes a fast, repeatable
"did my prompt/retriever-setting change break any golden answer" regression
gate.

## Why two layers instead of one

Retrieval and generation fail independently — a perfect retriever paired
with a bad prompt still hallucinates, and a great prompt can't save an
answer built on the wrong retrieved chunk (as Q7 shows). Splitting the eval
this way makes failures diagnosable: if `retrieval_eval.py` fails on a
question, the bug is upstream (chunking/embedding/retriever config); if only
`prompt_regression.py` fails on it, the right context was found but the LLM
still got it wrong.
