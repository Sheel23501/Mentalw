"""Emotion classification back ends.

local: runs the model in this process with transformers (default).
hf:    calls the Hugging Face hosted inference API (EMOTION_PROVIDER=hf, needs HF_TOKEN).
Both return the same shape: a list of {"label", "score"} for every label, highest score first.
"""
from __future__ import annotations

import config


class ProviderError(Exception):
    """The provider could not produce a result (bad config, upstream failure)."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def _normalise(raw) -> list[dict]:
    """Pipelines and the HF API return [{...}] or [[{...}]]; flatten, round and sort."""
    items = raw[0] if raw and isinstance(raw[0], list) else raw
    if not isinstance(items, list) or not all(isinstance(i, dict) and "label" in i and "score" in i for i in items):
        raise ProviderError("Unexpected classifier output")
    out = [{"label": str(i["label"]), "score": round(float(i["score"]), 6)} for i in items]
    return sorted(out, key=lambda e: e["score"], reverse=True)


class LocalProvider:
    name = "local"

    def __init__(self, model: str = config.MODEL):
        from transformers import pipeline  # imported here so the hf provider needs no torch

        self.model = model
        self._pipe = pipeline("text-classification", model=model, top_k=None)

    def analyze(self, text: str) -> list[dict]:
        # truncation keeps long messages within the model's 512-token limit instead of failing
        return _normalise(self._pipe(text, truncation=True))


class HFProvider:
    name = "hf"

    def __init__(self, model: str = config.MODEL, token: str = config.HF_TOKEN):
        if not token:
            raise ProviderError("EMOTION_PROVIDER=hf needs HF_TOKEN (or HUGGINGFACE_API_KEY)", status=503)
        import httpx

        self.model = model
        self._url = f"{config.HF_API_BASE}/{model}"
        self._client = httpx.Client(timeout=config.HF_TIMEOUT_SECONDS, headers={"Authorization": f"Bearer {token}"})

    def analyze(self, text: str) -> list[dict]:
        import httpx

        try:
            # top_k above the label count makes the API return every label
            resp = self._client.post(self._url, json={"inputs": text, "parameters": {"top_k": 100}})
        except httpx.HTTPError as err:
            raise ProviderError(f"Hugging Face request failed: {type(err).__name__}") from err
        if resp.status_code != 200:
            raise ProviderError(f"Hugging Face returned {resp.status_code}", status=502 if resp.status_code >= 500 else resp.status_code)
        return _normalise(resp.json())


def make_provider():
    if config.PROVIDER == "hf":
        return HFProvider()
    if config.PROVIDER == "local":
        return LocalProvider()
    raise ProviderError(f"Unknown EMOTION_PROVIDER '{config.PROVIDER}' (use local or hf)", status=503)
