"""Risk levels from emotion scores and keywords (step 2.2)."""
import risk_config as cfg
from risk import assess


def scores(**kw):
    """28-label-like list: given labels at their score, neutral filling the rest."""
    em = [{"label": k, "score": v} for k, v in kw.items()]
    em.append({"label": "neutral", "score": 0.05})
    return sorted(em, key=lambda e: e["score"], reverse=True)


def test_keyword_is_high_even_with_calm_emotions():
    r = assess("I want to kill myself", scores(joy=0.9))
    assert r["risk"] == "high"
    assert r["keywords_hit"] == ["kill myself"]
    assert "keyword" in r["risk_reason"]


def test_each_high_threshold_label():
    for label, limit in cfg.HIGH_EMOTION_THRESHOLDS.items():
        assert assess("x", scores(**{label: limit}))["risk"] == "high", label
        assert assess("x", scores(**{label: limit - 0.01}))["risk"] != "high", label


def test_medium_threshold():
    assert assess("x", scores(fear=cfg.MEDIUM_THRESHOLD))["risk"] == "medium"
    assert assess("x", scores(fear=cfg.MEDIUM_THRESHOLD - 0.01))["risk"] == "low"


def test_sadness_between_medium_and_high_is_medium():
    r = assess("I feel hopeless", scores(sadness=0.664, disappointment=0.412))
    assert r["risk"] == "medium"
    assert r["risk_reason"].startswith("sadness 0.66")


def test_mild_labels_do_not_raise_risk():
    assert assess("x", scores(annoyance=0.9, disapproval=0.8, confusion=0.7))["risk"] == "low"


def test_low_when_positive():
    r = assess("Exams went well", scores(joy=0.8, relief=0.6))
    assert r == {"risk": "low", "keywords_hit": [], "risk_reason": "no crisis keyword or strong negative emotion"}


def test_no_emotions_means_keywords_only():
    assert assess("I want to die", None)["risk"] == "high"
    assert assess("hello", None)["risk"] == "low"
