"""
Repro for BUG-03: _filter_text silently strips non-Latin/non-Vietnamese text
during ingestion, corrupting content for any other language.

Source: rag_chatbot/core/ingestion/ingestion.py, LocalDataIngestion._filter_text()
    pattern = r'[a-zA-Z0-9 À-ưẠ-ỹ`~!@#$%^&*()_\-+=\[\]{}|\\;:\'",.<>/?]+'

The allow-list only covers ASCII + Latin Extended-A/B & Vietnamese tone-mark
ranges. Any PDF containing Japanese, Chinese, Korean, Thai, Cyrillic, Arabic,
or emoji content gets those characters deleted before chunking/embedding,
not flagged, not logged - the document is silently degraded.
"""

import re

pattern = r'[a-zA-Z0-9 À-ưẠ-ỹ`~!@#$%^&*()_\-+=\[\]{}|\\;:\'",.<>/?]+'


def filter_text(text):
    matches = re.findall(pattern, text)
    filtered_text = " ".join(matches)
    return re.sub(r"\s+", " ", filtered_text.strip())


samples = {
    "English": "Revenue grew 12% in Q3, 2024.",
    "Vietnamese": "Doanh thu tăng 12% trong quý 3.",
    "Japanese": "第3四半期の売上は12%増加しました。",
    "Chinese (Simplified)": "第三季度收入增长了12%。",
    "Korean": "3분기 매출이 12% 증가했습니다.",
    "Russian (Cyrillic)": "Выручка выросла на 12% в третьем квартале.",
    "Thai": "รายได้เพิ่มขึ้น 12% ในไตรมาสที่ 3",
}

for lang, text in samples.items():
    out = filter_text(text)
    status = "OK" if out.strip() and any(c.isalpha() for c in out) else "STRIPPED TO NUMBERS/PUNCT ONLY"
    print(f"[{lang}]")
    print(f"  in : {text}")
    print(f"  out: {out!r}  <- {status}")
    print()
