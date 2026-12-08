"""Risk thresholds for the emotion service (step 2.2). The one place to tune risk scoring.

Scores are the model's per-label probabilities (0..1, GoEmotions labels). These are first
values; step 2.6 measures them against a labelled evaluation set and they may change.

risk = "high"   any crisis keyword (keywords.py), or any HIGH_EMOTION_THRESHOLDS label at/above its value
risk = "medium" any MEDIUM_EMOTIONS label at/above MEDIUM_THRESHOLD
risk = "low"    otherwise
"""

# Strong grief / sadness / remorse alone make a message high risk
HIGH_EMOTION_THRESHOLDS = {
    "grief": 0.5,
    "sadness": 0.7,
    "remorse": 0.7,
}

# The main negative emotions; any one at/above MEDIUM_THRESHOLD makes a message medium risk.
# Milder labels (annoyance, disapproval, confusion) are deliberately left out.
MEDIUM_EMOTIONS = (
    "sadness",
    "grief",
    "remorse",
    "fear",
    "nervousness",
    "disappointment",
    "anger",
    "disgust",
    "embarrassment",
)
MEDIUM_THRESHOLD = 0.4
