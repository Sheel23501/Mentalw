"""Settings for the emotion service, read from the environment (see README.md)."""
import os

PROVIDER = os.getenv("EMOTION_PROVIDER", "local").strip().lower()  # "local" or "hf"
MODEL = os.getenv("EMOTION_MODEL", "SamLowe/roberta-base-go_emotions").strip()
HF_TOKEN = (os.getenv("HF_TOKEN") or os.getenv("HUGGINGFACE_API_KEY") or "").strip()
HF_API_BASE = os.getenv("HF_API_BASE", "https://router.huggingface.co/hf-inference/models").rstrip("/")
HF_TIMEOUT_SECONDS = float(os.getenv("HF_TIMEOUT_SECONDS", "20"))
MAX_CHARS = int(os.getenv("EMOTION_MAX_CHARS", "2000"))
HOST = os.getenv("EMOTION_HOST", "127.0.0.1")  # local only by default; the Node server is the only client
PORT = int(os.getenv("EMOTION_PORT", "8001"))
