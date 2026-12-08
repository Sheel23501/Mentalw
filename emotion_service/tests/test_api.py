"""/analyze and /health with a stand-in model (no download needed). Step 2.2."""
import pytest
from fastapi.testclient import TestClient

import app as service
from providers import ProviderError


class StubProvider:
    name = "stub"
    model = "stub-model"

    def __init__(self, emotions=None, fail=None):
        self._emotions = emotions
        self._fail = fail

    def analyze(self, text):
        if self._fail:
            raise self._fail
        return self._emotions


SAD = [{"label": "sadness", "score": 0.66}, {"label": "disappointment", "score": 0.41}, {"label": "neutral", "score": 0.03}]
GRIEF = [{"label": "grief", "score": 0.72}, {"label": "sadness", "score": 0.2}]
CALM = [{"label": "neutral", "score": 0.9}, {"label": "joy", "score": 0.05}]


@pytest.fixture
def client():
    saved = dict(service.state)
    yield TestClient(service.app)  # no "with": the lifespan (real model load) does not run
    service.state.clear()
    service.state.update(saved)


def use(provider, error=None):
    service.state["provider"] = provider
    service.state["error"] = error


def test_response_shape_and_medium(client):
    use(StubProvider(SAD))
    body = client.post("/analyze", json={"text": "I feel hopeless"}).json()
    assert body["risk"] == "medium"
    assert body["keywords_hit"] == []
    assert body["emotions"] == SAD and body["top"] == SAD[0]
    assert {"risk_reason", "provider", "model", "latency_ms", "model_error"} <= body.keys()
    assert body["model_error"] is None


def test_high_from_grief(client):
    use(StubProvider(GRIEF))
    assert client.post("/analyze", json={"text": "my mother passed away"}).json()["risk"] == "high"


def test_high_from_keyword_with_calm_model(client):
    use(StubProvider(CALM))
    body = client.post("/analyze", json={"text": "khud ko maar dunga"}).json()
    assert body["risk"] == "high"
    assert body["keywords_hit"] == ["khud ko maar dunga/dungi"]


def test_low(client):
    use(StubProvider(CALM))
    assert client.post("/analyze", json={"text": "had a nice day"}).json()["risk"] == "low"


def test_model_down_keyword_still_high(client):
    use(None, error="model failed to load")
    res = client.post("/analyze", json={"text": "I want to end my life"})
    assert res.status_code == 200
    body = res.json()
    assert body["risk"] == "high" and body["emotions"] == []
    assert "keywords only" in body["risk_reason"]
    assert "model failed to load" in body["model_error"]


def test_model_down_without_keyword_is_an_error_not_low(client):
    use(None, error="model failed to load")
    assert client.post("/analyze", json={"text": "had a nice day"}).status_code == 503


def test_provider_error_keyword_still_high(client):
    use(StubProvider(fail=ProviderError("Hugging Face returned 503", status=502)))
    res = client.post("/analyze", json={"text": "मैं मरना चाहती हूं"})
    assert res.status_code == 200 and res.json()["risk"] == "high"
    res = client.post("/analyze", json={"text": "hello"})
    assert res.status_code == 502


def test_validation(client):
    use(StubProvider(CALM))
    assert client.post("/analyze", json={"text": "   "}).status_code == 400
    assert client.post("/analyze", json={"text": "a" * 2001}).status_code == 400
    assert client.post("/analyze", json={}).status_code == 422


def test_health_reports_state(client):
    use(None, error="boom")
    h = client.get("/health").json()
    assert h["ready"] is False and h["error"] == "boom"
