"""
AI-native QA: answer-level prompt regression test.

Unlike retrieval_eval.py, this drives the REAL chat pipeline end-to-end
(ingestion -> retriever -> LLM) via LocalRAGPipeline, exactly as the Gradio
UI does, and checks the generated answers against the golden QA set with
cheap deterministic keyword assertions (no second "teacher" LLM/judge
required, so this is fast/free enough to run as a CI regression gate on
every prompt or retriever-setting change).

Requires a reachable LLM (Ollama running locally, or an OpenAI model name
+ OPENAI_API_KEY). NOT executed in the environment this QA pass was done in
(no Ollama installed here - see BUG-04/BUG-01) - written and ready to run
once a model is available. For heavier, LLM-judged metrics (faithfulness,
answer relevancy, context relevancy), see the project's own
rag_chatbot/eval/__main__.py, which this script deliberately complements
rather than duplicates: that module needs a *second* "teacher" LLM and a
pre-generated dataset; this script needs only the golden set already in this
folder and is meant to be fast enough to run on every PR.

Usage (from repo root, once Ollama is running):
    uv run --python 3.11 python qa/ai-eval/prompt_regression.py \\
        --model llama3.1:8b-instruct-q8_0 --host localhost
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from rag_chatbot.pipeline import LocalRAGPipeline  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DOC_PATH = os.path.join(HERE, "sample_doc.txt")
QA_SET_PATH = os.path.join(HERE, "golden_qa_set.json")
RESULTS_DIR = os.path.join(HERE, "results")

# Heuristic phrases suggesting the model is (correctly) declining to answer
# an out-of-scope question rather than fabricating one.
DECLINE_PHRASES = [
    "don't know", "do not know", "not mentioned", "not provided",
    "no information", "not covered", "cannot find", "not specified",
    "not in the", "unable to find", "not available in",
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, help="Ollama model name or an OpenAI model name")
    parser.add_argument("--host", default="localhost")
    args = parser.parse_args()

    with open(QA_SET_PATH, encoding="utf-8") as f:
        qa_set = json.load(f)

    pipeline = LocalRAGPipeline(host=args.host)
    pipeline.set_model_name(args.model)
    pipeline.set_chat_mode()
    pipeline.store_nodes(input_files=[DOC_PATH])
    pipeline.set_chat_mode()  # rebuild engine now that nodes exist -> RAG mode

    results = []
    passed = 0
    for item in qa_set["items"]:
        response = pipeline.query(mode="QA", message=item["question"], chatbot=[])
        answer = "".join(response.response_gen)

        record = {"id": item["id"], "type": item["type"], "question": item["question"], "answer": answer}

        if item["type"] == "in_scope":
            required = item.get("expected_answer_keywords", [])
            found = [kw for kw in required if kw.lower() in answer.lower()]
            ok = len(found) > 0  # at least one expected keyword present
            record.update({"pass": ok, "found_keywords": found})
        else:
            declined = any(p in answer.lower() for p in DECLINE_PHRASES)
            record.update({
                "pass": declined,
                "note": "heuristic only: checks for a 'not in context' style decline phrase; "
                        "a human should still eyeball this for confident-sounding fabrication "
                        "that doesn't match any decline phrase.",
            })

        results.append(record)
        passed += int(record["pass"])

    os.makedirs(RESULTS_DIR, exist_ok=True)
    out_path = os.path.join(RESULTS_DIR, f"prompt_regression_result_{args.model.replace(':', '_')}.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"model": args.model, "results": results}, f, indent=2)

    print(f"\n{passed}/{len(results)} checks passed. Full results: {out_path}")
    if passed < len(results):
        sys.exit(1)


if __name__ == "__main__":
    main()
