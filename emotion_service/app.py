"""TruCare emotion detection service (Phase 2, TruCare Institutions only).

TruCare NGO has no AI and no emotion detection: never call this service from it.

GET  /health   -> {"status", "ready", "provider", "model", "error"}
POST /analyze  {"text": "..."} -> {"emotions": [{"label", "score"}...], "top", "provider", "model", "latency_ms"}
"""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

import config
from providers import ProviderError, make_provider

log = logging.getLogger("emotion_service")
state: dict = {"provider": None, "error": None}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the model once at startup; /health reports progress and failures
    started = time.perf_counter()
    try:
        state["provider"] = make_provider()
        # Local model only: one warm-up inference so the first real message isn't slow
        # (~2.7s cold vs ~0.2s warm). The hf provider makes no network call at startup.
        if state["provider"].name == "local":
            state["provider"].analyze("warm up")
        log.info("Emotion provider %s ready (%s) in %.1fs", config.PROVIDER, config.MODEL, time.perf_counter() - started)
    except Exception as err:  # keep the service up so /health can explain what is wrong
        state["error"] = str(err)
        log.error("Emotion provider failed to start: %s", err)
    yield


app = FastAPI(title="TruCare emotion service", version="0.1.0", lifespan=lifespan)


class AnalyzeRequest(BaseModel):
    text: str


@app.get("/health")
def health():
    ready = state["provider"] is not None
    return {
        "status": "ok" if ready else "error",
        "ready": ready,
        "provider": config.PROVIDER,
        "model": config.MODEL,
        "error": state["error"],
    }


@app.post("/analyze")
def analyze(body: AnalyzeRequest):
    # Plain def: FastAPI runs it in a worker thread, so model inference doesn't block the event loop
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="text must not be empty")
    if len(text) > config.MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"text is longer than {config.MAX_CHARS} characters")
    provider = state["provider"]
    if provider is None:
        raise HTTPException(status_code=503, detail=f"emotion model not available: {state['error']}")

    started = time.perf_counter()
    try:
        emotions = provider.analyze(text)
    except ProviderError as err:
        raise HTTPException(status_code=err.status, detail=str(err)) from err
    latency_ms = round((time.perf_counter() - started) * 1000, 1)
    return {
        "emotions": emotions,
        "top": emotions[0] if emotions else None,
        "provider": provider.name,
        "model": provider.model,
        "latency_ms": latency_ms,
    }


if __name__ == "__main__":
    import uvicorn

    logging.basicConfig(level=logging.INFO)
    uvicorn.run(app, host=config.HOST, port=config.PORT)
