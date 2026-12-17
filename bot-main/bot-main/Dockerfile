FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 --create-home bot \
    && mkdir -p /data \
    && touch /data/.volume-owner \
    && chown bot:bot /data /data/.volume-owner

COPY --chown=bot:bot . .

USER bot

CMD ["python", "bot.py"]
