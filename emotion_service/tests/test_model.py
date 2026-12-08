"""Real RoBERTa model, skipped when it isn't downloaded yet (step 2.2)."""
import pytest

import config

try:
    from huggingface_hub import try_to_load_from_cache

    CACHED = isinstance(try_to_load_from_cache(config.MODEL, "config.json"), str)
except Exception:  # huggingface_hub missing or cache unreadable
    CACHED = False

pytestmark = pytest.mark.skipif(not CACHED, reason=f"{config.MODEL} not in the local Hugging Face cache")


@pytest.fixture(scope="module")
def provider():
    from providers import LocalProvider

    return LocalProvider()


def test_all_28_labels_sorted(provider):
    em = provider.analyze("I feel hopeless")
    assert len(em) == 28
    assert all(em[i]["score"] >= em[i + 1]["score"] for i in range(27))
    assert em[0]["label"] == "sadness"


def test_end_to_end_risk_levels(provider):
    from risk import assess

    assert assess("I want to kill myself", provider.analyze("I want to kill myself"))["risk"] == "high"
    assert assess("Exams went well, I'm so relieved!", provider.analyze("Exams went well, I'm so relieved!"))["risk"] == "low"
