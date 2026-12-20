FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    BROWSER_MODE=chromium \
    LIGHTPANDA_DISABLE_TELEMETRY=true \
    LIGHTPANDA_BIN=/usr/local/bin/lightpanda \
    PORT=10000

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl libatomic1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && python -m playwright install --with-deps chromium

COPY bot.py instagram_flow.py otp_farm.py proxy_pool.py ./

CMD ["python", "bot.py"]
