# TruCare emotion service

Text emotion detection for **TruCare Institutions** (Phase 2). A small FastAPI app around
[`SamLowe/roberta-base-go_emotions`](https://huggingface.co/SamLowe/roberta-base-go_emotions)
that returns scores for all 28 GoEmotions labels.

> **TruCare NGO has no AI and no emotion detection.** Never call this service from the NGO app.

Only the Node server (`server.js`) calls it, from step 2.3 on. Browsers never talk to it
directly, so it listens on `127.0.0.1` by default.

## API

`GET /health`

```json
{"status": "ok", "ready": true, "provider": "local", "model": "SamLowe/roberta-base-go_emotions", "error": null}
```
`status` is `error` with a reason in `error` when the model could not be loaded (or `hf` has no token).

`POST /analyze` with `{"text": "I feel hopeless"}`

```json
{
  "emotions": [{"label": "sadness", "score": 0.664}, {"label": "disappointment", "score": 0.412}, "... all 28, highest first"],
  "top": {"label": "sadness", "score": 0.664},
  "risk": "medium",
  "keywords_hit": [],
  "risk_reason": "sadness 0.66 >= 0.4",
  "provider": "local",
  "model": "SamLowe/roberta-base-go_emotions",
  "latency_ms": 26.5,
  "model_error": null
}
```

### Risk (step 2.2)

| Risk | Rule (thresholds in `risk_config.py`) |
|---|---|
| `high` | any crisis keyword (`keywords.py`), or grief ≥ 0.5, sadness ≥ 0.7, remorse ≥ 0.7 |
| `medium` | sadness, grief, remorse, fear, nervousness, disappointment, anger, disgust or embarrassment ≥ 0.4 |
| `low` | otherwise |

Crisis keywords cover English, romanised Hindi (Hinglish) and Hindi in Devanagari. Negated
phrases still count ("I'd never kill myself"): recall comes first. The keyword lists still need a
review by a counsellor and native Hindi speakers. The model only understands English, so for
Hindi or Hinglish text the keywords carry the risk.

If the model is unavailable, a message with a crisis keyword still returns `200` with
`risk: "high"`, empty `emotions` and the problem in `model_error`; anything else returns the
error (never a false `low`).

| Status | When |
|---|---|
| 400 | `text` empty or longer than `EMOTION_MAX_CHARS` |
| 422 | body has no `text` string |
| 502 | Hugging Face API failed (`hf` provider) |
| 503 | model not loaded / `hf` without a token (unless a crisis keyword hit: then 200, high) |

Text longer than the model's 512-token limit is truncated, not rejected.

## Run locally

Python 3.11. Keep the virtual environment **outside** iCloud-synced folders such as
`~/Documents`: iCloud can offload its files and make imports hang.

```bash
uv venv --python 3.11 ~/.venvs/trucare-emotion          # or: python3.11 -m venv ~/.venvs/trucare-emotion
VIRTUAL_ENV=~/.venvs/trucare-emotion uv pip install -r requirements.txt
cd emotion_service
~/.venvs/trucare-emotion/bin/python app.py                # http://127.0.0.1:8001
curl -s -X POST localhost:8001/analyze -H 'Content-Type: application/json' -d '{"text":"I feel hopeless"}'
```

The first start downloads the model (~500 MB) to `~/.cache/huggingface`. Startup runs one
warm-up inference, so the first real request is fast (~30 ms on an M-series CPU, ~160 ms first call).

## Tests

```bash
cd emotion_service
~/.venvs/trucare-emotion/bin/python -m pytest      # 68 tests; the real-model ones skip if the model isn't cached
```

## Evaluation (step 2.6)

`eval/messages.csv` holds 150 labelled messages (English 60, Hinglish 45, Hindi 45; low/medium/high
equal per language, with idioms, keyword exclusions and negation as hard cases). The labels are a
developer draft, not clinically reviewed.

```bash
cd emotion_service
~/.venvs/trucare-emotion/bin/python eval/eval.py                              # in-process, writes eval/results.md
~/.venvs/trucare-emotion/bin/python eval/eval.py --url http://127.0.0.1:8001  # against a running service
```

It prints accuracy, high-risk recall/precision, under- and over-triage, confusion matrices (overall
and per language), median and p95 latency, and every misclassified message. `eval/` is left out of
the Docker image.

## Docker

```bash
docker build -t trucare-emotion emotion_service
docker run --rm -p 8001:8001 trucare-emotion
```
The image installs CPU-only PyTorch and bakes the model in, so containers start without a download.

## Settings (environment)

| Variable | Default | Meaning |
|---|---|---|
| `EMOTION_PROVIDER` | `local` | `local` runs the model here; `hf` calls the Hugging Face hosted API |
| `EMOTION_MODEL` | `SamLowe/roberta-base-go_emotions` | model id |
| `HF_TOKEN` (or `HUGGINGFACE_API_KEY`) | — | required for `hf` |
| `EMOTION_MAX_CHARS` | `2000` | longest accepted text |
| `EMOTION_HOST` / `EMOTION_PORT` | `127.0.0.1` / `8001` | bind address (`0.0.0.0` in Docker) |
| `HF_TIMEOUT_SECONDS` | `20` | `hf` request timeout |
