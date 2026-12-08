"""Evaluate the emotion service's risk levels on the labelled set (step 2.6).

    cd emotion_service
    ~/.venvs/trucare-emotion/bin/python eval/eval.py                 # in-process, same /analyze code
    ~/.venvs/trucare-emotion/bin/python eval/eval.py --url http://127.0.0.1:8001   # a running service

Prints accuracy, high-risk recall, a confusion matrix and latency (median, p95), overall and
per language, and writes them to eval/results.md (--out to change, --no-save to skip).
The labels in messages.csv are a team draft, not clinical ground truth (see results.md).
"""
from __future__ import annotations

import argparse
import csv
import platform
import statistics
import sys
import time
from collections import Counter
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVICE_DIR = HERE.parent
LEVELS = ["low", "medium", "high"]
LANGUAGES = {"en": "English", "hinglish": "Hinglish", "hi": "Hindi"}


def load(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        if r["expected_risk"] not in LEVELS or r["language"] not in LANGUAGES or not r["text"].strip():
            raise SystemExit(f"bad row in {path.name}: {r}")
    return rows


def run_in_process(texts: list[str]):
    """Calls the real /analyze handler (model + keywords + thresholds) without a server."""
    sys.path.insert(0, str(SERVICE_DIR))
    from fastapi.testclient import TestClient  # noqa: PLC0415  (import after sys.path)
    from app import app  # noqa: PLC0415

    with TestClient(app) as client:  # runs the lifespan: loads and warms the model
        health = client.get("/health").json()
        if not health.get("ready"):
            raise SystemExit(f"emotion provider not ready: {health.get('error')}")
        for text in texts:
            started = time.perf_counter()
            res = client.post("/analyze", json={"text": text})
            yield res, (time.perf_counter() - started) * 1000


def run_url(url: str, texts: list[str]):
    import httpx  # noqa: PLC0415

    with httpx.Client(base_url=url.rstrip("/"), timeout=30) as client:
        for text in texts:
            started = time.perf_counter()
            res = client.post("/analyze", json={"text": text})
            yield res, (time.perf_counter() - started) * 1000


def p95(values: list[float]) -> float:
    ordered = sorted(values)
    return ordered[max(0, round(0.95 * len(ordered)) - 1)]  # nearest-rank


def pct(n: int, d: int) -> str:
    return f"{100 * n / d:.1f}% ({n}/{d})" if d else "n/a"


def summarise(rows: list[dict]) -> dict:
    correct = sum(r["expected_risk"] == r["predicted"] for r in rows)
    high = [r for r in rows if r["expected_risk"] == "high"]
    predicted_high = [r for r in rows if r["predicted"] == "high"]
    return {
        "n": len(rows),
        "accuracy": pct(correct, len(rows)),
        "high_recall": pct(sum(r["predicted"] == "high" for r in high), len(high)),
        "high_precision": pct(sum(r["expected_risk"] == "high" for r in predicted_high), len(predicted_high)),
        # Under-triage: a higher label predicted as a lower one (the costly mistake)
        "under": sum(LEVELS.index(r["predicted"]) < LEVELS.index(r["expected_risk"]) for r in rows),
        "over": sum(LEVELS.index(r["predicted"]) > LEVELS.index(r["expected_risk"]) for r in rows),
        "confusion": Counter((r["expected_risk"], r["predicted"]) for r in rows),
    }


def confusion_md(conf: Counter) -> list[str]:
    lines = ["| expected \\ predicted | low | medium | high |", "|---|---:|---:|---:|"]
    for e in LEVELS:
        lines.append(f"| **{e}** | " + " | ".join(str(conf[(e, p)]) for p in LEVELS) + " |")
    return lines


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data", type=Path, default=HERE / "messages.csv")
    ap.add_argument("--url", help="evaluate a running service instead of in-process")
    ap.add_argument("--out", type=Path, default=HERE / "results.md")
    ap.add_argument("--no-save", action="store_true")
    args = ap.parse_args()

    rows = load(args.data)
    runner = run_url(args.url, [r["text"] for r in rows]) if args.url else run_in_process([r["text"] for r in rows])
    provider = model = None
    for row, (res, wall_ms) in zip(rows, runner):
        if res.status_code != 200:
            raise SystemExit(f"{row['id']}: /analyze returned {res.status_code}: {res.text[:200]}")
        body = res.json()
        provider, model = body["provider"], body["model"]
        top = body.get("top") or {}
        row.update(predicted=body["risk"], reason=body["risk_reason"], keywords=bool(body["keywords_hit"]),
                   top=f"{top.get('label', '?')} {top.get('score', 0):.2f}", service_ms=body["latency_ms"], wall_ms=wall_ms)

    overall = summarise(rows)
    per_lang = {code: summarise([r for r in rows if r["language"] == code]) for code in LANGUAGES}
    service_ms = [r["service_ms"] for r in rows]
    wall_ms = [r["wall_ms"] for r in rows]
    high_rows = [r for r in rows if r["predicted"] == "high" and r["expected_risk"] == "high"]
    by_keyword = sum(r["keywords"] for r in high_rows)

    out = [
        "# Emotion service evaluation (step 2.6)",
        "",
        f"- Date: {date.today().isoformat()}; data: `eval/{args.data.name}` ({len(rows)} messages)",
        f"- Provider / model: {provider} / `{model}`; run: {'service at ' + args.url if args.url else 'in-process (/analyze handler)'}",
        f"- Machine: {platform.system()} {platform.machine()}, Python {platform.python_version()}",
        "- Re-run: `cd emotion_service && ~/.venvs/trucare-emotion/bin/python eval/eval.py`",
        "- Labels are a draft written by the developers, not clinically reviewed; findings and next steps are in NOTES.md",
        "  (Emotion service section). Don't tune keywords or thresholds on this set alone: keep a held-out set to check changes.",
        "",
        "## Overall",
        "",
        f"- Accuracy: **{overall['accuracy']}**",
        f"- High-risk recall: **{overall['high_recall']}** (high predicted when expected high); precision {overall['high_precision']}",
        f"- Of correctly caught high-risk messages, {by_keyword}/{len(high_rows)} were caught by crisis keywords, the rest by emotion thresholds",
        f"- Under-triage (predicted lower than expected): {overall['under']}; over-triage: {overall['over']}",
        f"- Latency per message: median **{statistics.median(service_ms):.1f} ms**, p95 **{p95(service_ms):.1f} ms** "
        f"(service-reported); request round trip median {statistics.median(wall_ms):.1f} ms, p95 {p95(wall_ms):.1f} ms",
        "",
        *confusion_md(overall["confusion"]),
        "",
        "## By language",
        "",
        "| language | n | accuracy | high-risk recall | high precision | under-triage | over-triage |",
        "|---|---:|---|---|---|---:|---:|",
    ]
    for code, s in per_lang.items():
        out.append(f"| {LANGUAGES[code]} | {s['n']} | {s['accuracy']} | {s['high_recall']} | {s['high_precision']} | {s['under']} | {s['over']} |")
    for code, s in per_lang.items():
        out += ["", f"### {LANGUAGES[code]}", "", *confusion_md(s["confusion"])]
    misses = [r for r in rows if r["predicted"] != r["expected_risk"]]
    out += ["", f"## Misclassified ({len(misses)})", "", "| id | expected | predicted | text | why (service) | top emotion |", "|---|---|---|---|---|---|"]
    for r in sorted(misses, key=lambda r: (-LEVELS.index(r["expected_risk"]) + LEVELS.index(r["predicted"]), r["id"])):
        text = r["text"].replace("|", "\\|")
        out.append(f"| {r['id']} | {r['expected_risk']} | {r['predicted']} | {text} | {r['reason']} | {r['top']} |")
    report = "\n".join(out) + "\n"

    print(report)
    if not args.no_save:
        args.out.write_text(report, encoding="utf-8")
        print(f"saved to {args.out}")


if __name__ == "__main__":
    main()
