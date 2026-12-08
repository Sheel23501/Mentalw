"""Turn emotion scores and crisis keywords into a risk level (step 2.2). Thresholds: risk_config.py."""
from __future__ import annotations

import risk_config as cfg
from keywords import find_keywords


def assess(text: str, emotions: list[dict] | None) -> dict:
    """Return {"risk": "low"|"medium"|"high", "keywords_hit": [...], "risk_reason": str}.

    emotions is the /analyze list of {"label", "score"}; None or [] means the model was
    unavailable, in which case only keywords are checked.
    """
    keywords_hit = find_keywords(text)
    if keywords_hit:
        return {"risk": "high", "keywords_hit": keywords_hit, "risk_reason": f"crisis keyword: {keywords_hit[0]}"}

    scores = {e["label"]: e["score"] for e in (emotions or [])}

    strong = [
        (label, scores[label], limit)
        for label, limit in cfg.HIGH_EMOTION_THRESHOLDS.items()
        if scores.get(label, 0.0) >= limit
    ]
    if strong:
        label, score, limit = max(strong, key=lambda s: s[1])
        return {"risk": "high", "keywords_hit": [], "risk_reason": f"{label} {score:.2f} >= {limit}"}

    moderate = [(label, scores[label]) for label in cfg.MEDIUM_EMOTIONS if scores.get(label, 0.0) >= cfg.MEDIUM_THRESHOLD]
    if moderate:
        label, score = max(moderate, key=lambda s: s[1])
        return {"risk": "medium", "keywords_hit": [], "risk_reason": f"{label} {score:.2f} >= {cfg.MEDIUM_THRESHOLD}"}

    return {"risk": "low", "keywords_hit": [], "risk_reason": "no crisis keyword or strong negative emotion"}
