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
  "provider": "local",
  "model": "SamLowe/roberta-base-go_emotions",
  "latency_ms": 26.5
}
```

| Status | When |
|---|---|
| 400 | `text` empty or longer than `EMOTION_MAX_CHARS` |
| 422 | body has no `text` string |
| 502 | Hugging Face API failed (`hf` provider) |
| 503 | model not loaded / `hf` without a token |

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
