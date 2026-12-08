"""The evaluation set (step 2.6) stays well-formed: 100-200 rows, every language and level present."""
import csv
from collections import Counter
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "eval" / "messages.csv"


def test_eval_set_shape():
    with DATA.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert 100 <= len(rows) <= 200
    assert len({r["id"] for r in rows}) == len(rows), "ids must be unique"
    assert all(r["text"].strip() for r in rows)
    counts = Counter((r["language"], r["expected_risk"]) for r in rows)
    for lang in ("en", "hinglish", "hi"):
        for level in ("low", "medium", "high"):
            assert counts[(lang, level)] >= 10, (lang, level)
    assert set(counts) == {(l, v) for l in ("en", "hinglish", "hi") for v in ("low", "medium", "high")}
