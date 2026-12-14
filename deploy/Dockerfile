# syntax=docker/dockerfile:1
# Single production image: three services, the built web app and Caddy on :7860.
# Build from the repo root: docker build -f deploy/Dockerfile .

ARG NODE_VERSION=22
ARG PYTHON_VERSION=3.12

FROM node:${NODE_VERSION}-slim AS node-build
WORKDIR /src
COPY package.json package-lock.json ./
COPY services/inbox/package.json services/inbox/
COPY web/package.json web/
RUN npm ci
COPY services/inbox services/inbox
COPY web web
COPY evals evals
COPY services/scoping/transcripts services/scoping/transcripts
ENV VITE_KNOWLEDGE_API_BASE=/api/knowledge \
    VITE_INBOX_API_BASE=/api/inbox \
    VITE_SCOPING_API_BASE=/api/scoping
RUN npm run build --workspace services/inbox \
 && npm run build --workspace web \
 && npm prune --omit=dev

FROM caddy:2 AS caddy

FROM node:${NODE_VERSION}-slim AS node-runtime

FROM python:${PYTHON_VERSION}-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node

RUN python -m venv /opt/venvs/runtime && /opt/venvs/runtime/bin/pip install honcho
COPY services/knowledge /build/knowledge
COPY services/scoping /build/scoping
RUN python -m venv /opt/venvs/knowledge && /opt/venvs/knowledge/bin/pip install /build/knowledge \
 && python -m venv /opt/venvs/scoping && /opt/venvs/scoping/bin/pip install /build/scoping \
 && rm -rf /build

# Hugging Face Spaces run the container as uid 1000.
RUN useradd --create-home --uid 1000 user
WORKDIR /app

COPY --from=node-build /src/node_modules /app/node_modules
COPY --from=node-build /src/services/inbox/package.json /app/services/inbox/package.json
COPY --from=node-build /src/services/inbox/dist /app/services/inbox/dist
COPY services/inbox/data /app/services/inbox/data
COPY --from=node-build /src/web/dist /app/web
COPY services/scoping/transcripts /app/services/scoping/transcripts
COPY prompts /app/prompts
COPY config /app/config
COPY deploy /app/deploy

ENV DATA_ROOT=/tmp/data \
    LLM_LEDGER_PATH=/tmp/data/llm_ledger.sqlite \
    XDG_CONFIG_HOME=/tmp/caddy/config \
    XDG_DATA_HOME=/tmp/caddy/data \
    NODE_ENV=production \
    KNOWLEDGE_DATA_DIR=/tmp/data/knowledge \
    KNOWLEDGE_SNAPSHOT_DIR=/app/deploy/data/knowledge \
    KNOWLEDGE_PROMPTS_DIR=/app/prompts/knowledge \
    KNOWLEDGE_PRICING_PATH=/app/config/pricing.json \
    INBOX_HOST=127.0.0.1 \
    INBOX_DATA_DIR=/tmp/data/inbox \
    INBOX_PROMPTS_DIR=/app/prompts/inbox \
    INBOX_SEED_PATH=/app/services/inbox/data/emails.json \
    INBOX_PRICING_PATH=/app/config/pricing.json \
    INBOX_KNOWLEDGE_URL=http://127.0.0.1:8001 \
    SCOPING_DATA_DIR=/tmp/data/scoping \
    SCOPING_TRANSCRIPTS_DIR=/app/services/scoping/transcripts \
    SCOPING_PROMPTS_DIR=/app/prompts/scoping \
    SCOPING_PRICING_PATH=/app/config/pricing.json \
    SCOPING_KNOWLEDGE_URL=http://127.0.0.1:8001

USER user
EXPOSE 7860
CMD ["python", "/app/deploy/entrypoint.py"]
