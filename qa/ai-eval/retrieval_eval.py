"""
AI-native QA: retrieval-layer evaluation.

Runs fully locally against the real ingestion + embedding pipeline used by
the app (rag_chatbot.core.ingestion, rag_chatbot.core.embedding) - no
Ollama/OpenAI required, since retrieval itself doesn't need an LLM. This is
the part of "AI-native QA" that's cheap to run on every change (a fast
"prompt/retrieval regression" signal), as opposed to full answer-groundedness
evaluation which does need a live LLM (see prompt_regression.py).

Usage (from repo root):
    uv run --python 3.11 python qa/ai-eval/retrieval_eval.py

Output: qa/ai-eval/results/retrieval_eval_result.json + a printed summary.
"""

import json
import os
import sys

from llama_index.core import Settings, VectorStoreIndex
from llama_index.core.retrievers import VectorIndexRetriever

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from rag_chatbot.core.embedding import LocalEmbedding  # noqa: E402
from rag_chatbot.core.ingestion import LocalDataIngestion  # noqa: E402
from rag_chatbot.setting import RAGSettings  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DOC_PATH = os.path.join(HERE, "sample_doc.txt")
QA_SET_PATH = os.path.join(HERE, "golden_qa_set.json")
RESULTS_DIR = os.path.join(HERE, "results")
TOP_K = 2  # small on purpose: forces the retriever to actually rank well
           # against the doc's other (distractor) sections rather than
           # trivially returning "everything" - see qa/ai-eval/README.md

# Smaller chunk_size than the app default (512) so sample_doc.txt's 9
# sections split into multiple distinct nodes, making hit-rate a meaningful
# discriminator instead of "1 doc -> 1 node -> always retrieved".
EVAL_SETTING = RAGSettings()
EVAL_SETTING.ingestion.chunk_size = 120
EVAL_SETTING.ingestion.chunk_overlap = 10


def main():
    with open(QA_SET_PATH, encoding="utf-8") as f:
        qa_set = json.load(f)

    print(f"Ingesting {DOC_PATH} (chunk_size={EVAL_SETTING.ingestion.chunk_size}) ...")
    Settings.embed_model = LocalEmbedding.set()
    ingestion = LocalDataIngestion(setting=EVAL_SETTING)
    nodes = ingestion.store_nodes(input_files=[DOC_PATH], embed_nodes=True)
    print(f"Produced {len(nodes)} node(s).")

    index = VectorStoreIndex(nodes=nodes)
    retriever = VectorIndexRetriever(index=index, similarity_top_k=TOP_K)

    results = []
    hits = 0
    in_scope_total = 0

    for item in qa_set["items"]:
        retrieved = retriever.retrieve(item["question"])
        retrieved_text = "\n---\n".join(n.get_content() for n in retrieved)

        record = {
            "id": item["id"],
            "type": item["type"],
            "question": item["question"],
            "retrieved_node_count": len(retrieved),
            "top_score": retrieved[0].score if retrieved else None,
        }

        if item["type"] == "in_scope":
            in_scope_total += 1
            required = item.get("must_contain_in_context", [])
            found = [phrase for phrase in required if phrase.lower() in retrieved_text.lower()]
            missing = [phrase for phrase in required if phrase not in found]
            hit = len(missing) == 0
            hits += int(hit)
            record.update({"hit": hit, "found_phrases": found, "missing_phrases": missing})
        else:
            # Out-of-scope probe: just record what context WOULD be handed to
            # the LLM, so a human/CI can sanity-check it doesn't accidentally
            # contain a plausible-looking but wrong answer.
            record.update({"retrieved_preview": retrieved_text[:300]})

        results.append(record)

    hit_rate = hits / in_scope_total if in_scope_total else None

    os.makedirs(RESULTS_DIR, exist_ok=True)
    out_path = os.path.join(RESULTS_DIR, "retrieval_eval_result.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"hit_rate": hit_rate, "top_k": TOP_K, "results": results}, f, indent=2)

    print()
    print(f"{'ID':6} {'type':12} {'hit':5} question")
    for r in results:
        hit_str = str(r.get("hit", "-"))
        print(f"{r['id']:6} {r['type']:12} {hit_str:5} {r['question'][:70]}")

    print()
    print(f"Retrieval hit-rate on in-scope questions: {hits}/{in_scope_total} = {hit_rate:.2%}")
    print(f"Full results written to {out_path}")

    if hit_rate is not None and hit_rate < 1.0:
        sys.exit(1)


if __name__ == "__main__":
    main()
