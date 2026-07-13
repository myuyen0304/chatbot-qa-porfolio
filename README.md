# Chatbot QA Portfolio

QA/testing portfolio built by applying a full manual + automated QA process
to a real, non-trivial app — a local RAG chatbot (Gradio UI + Ollama/OpenAI
+ LlamaIndex). Built while preparing to apply for a QA/Tester role.

## Structure

```
chatbot-qa-porfolio/
├── rag-chatbot/   <- the app under test (git submodule, my fork)
└── qa/            <- the QA work: test plan, test cases, bug reports,
                      Postman collection, Playwright suite, AI-eval
```

The app and the QA work are kept in **separate repos** on purpose: `qa/`
should read as an independent QA deliverable, not code contributed to the
app itself. `rag-chatbot/` is included as a submodule only so the exact
version being tested is pinned and reviewable.

## Setup

```
git clone --recurse-submodules https://github.com/myuyen0304/chatbot-qa-porfolio.git
```

(If already cloned without `--recurse-submodules`, run
`git submodule update --init` afterward.)

To run the app itself, follow `rag-chatbot/README.md`.

## What's in `qa/`

See [`qa/README.md`](qa/README.md) for the full breakdown. Summary:

| Folder | What's in it |
|---|---|
| `test-plan/` | Scope, test types, environment, risk areas |
| `test-cases/` | Manual test cases (functional/negative/regression/exploratory) |
| `bug-reports/` | Real bugs found, each with a runnable repro (script or documented live-app run) |
| `postman/` | Postman collection for the Ollama API surface the app depends on |
| `automation/` | Playwright suite driving the live app |
| `ai-eval/` | RAG-specific eval: retrieval hit-rate + prompt-regression harness |

## Approach

Testing was done hands-on against the real running app, not just from
reading source — bugs are backed by runnable repro scripts or documented
live-app runs, not hypothetical. Where a report's claim no longer matched
the current code or environment (e.g. Ollama went from "not installed" to
"installed" partway through), the report was corrected rather than left
stale — see individual bug reports for notes on this where relevant.
