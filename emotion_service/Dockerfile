# TruCare emotion service (Phase 2). Institutions only.
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models \
    EMOTION_HOST=0.0.0.0 \
    EMOTION_PORT=8001

WORKDIR /app

# CPU-only PyTorch from the PyTorch index (the default Linux wheel pulls in CUDA, ~2 GB more),
# then the rest; requirements.txt's torch==2.15.0 is satisfied by 2.15.0+cpu.
COPY requirements.txt .
RUN pip install --no-cache-dir torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements.txt

# Bake the model into the image so containers start without a download.
ARG EMOTION_MODEL=SamLowe/roberta-base-go_emotions
ENV EMOTION_MODEL=${EMOTION_MODEL}
RUN python -c "from transformers import pipeline; pipeline('text-classification', model='${EMOTION_MODEL}', top_k=None)"

COPY . .
RUN useradd --create-home --uid 10001 app && chown -R app /models /app
USER app

EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD python -c "import sys, urllib.request; sys.exit(0 if b'\"ready\":true' in urllib.request.urlopen('http://127.0.0.1:8001/health').read() else 1)"
CMD ["python", "app.py"]
