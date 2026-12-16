FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    LIGHTPANDA_DISABLE_TELEMETRY=true \
    LIGHTPANDA_BIN=/usr/local/bin/lightpanda \
    PORT=10000

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl libatomic1 \
    && curl -fsSL -o /usr/local/bin/lightpanda \
       https://github.com/lightpanda-io/browser/releases/download/1.0.9/lightpanda-x86_64-linux \
    && chmod +x /usr/local/bin/lightpanda \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY bot.py instagram_flow.py mailtm.py instatempmail.py ./

CMD ["python", "bot.py"]
