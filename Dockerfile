FROM ghcr.io/astral-sh/uv:0.9.11@sha256:5aa820129de0a600924f166aec9cb51613b15b68f1dcd2a02f31a500d2ede568 AS tools
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64 AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 LEDGER_DATA_DIR=/data HOME=/tmp
FROM base AS builder
COPY --from=tools /uv /usr/local/bin/uv
ENV UV_NO_CACHE=1 UV_PYTHON_DOWNLOADS=never
COPY api/pyproject.toml api/uv.lock ./
COPY api/src ./src
RUN --mount=type=secret,id=ca_bundle \
    python -c "import ctypes; ctypes.CDLL('libseccomp.so.2')" \
    && if [ -f /run/secrets/ca_bundle ]; then export SSL_CERT_FILE=/run/secrets/ca_bundle; fi \
    && uv sync --frozen --no-dev --no-editable \
    && find .venv -type d -name __pycache__ -prune -exec rm -rf {} + \
    && chmod -R a+rX /app/.venv
FROM base AS api
# Bound nested compute pools for concurrent analytics and Coach requests.
ENV OPENBLAS_NUM_THREADS=1 POLARS_MAX_THREADS=4
COPY --from=builder /app/.venv /app/.venv
RUN python -c "import ctypes; ctypes.CDLL('libseccomp.so.2')" \
    && install -d -m 0700 -o 10001 -g 10001 /data
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["/app/.venv/bin/python","-c","import urllib.request; urllib.request.urlopen('http://127.0.0.1:9000/health',timeout=3).close()"]
CMD ["/app/.venv/bin/uvicorn","trade_ledger.main:app","--host","0.0.0.0","--port","9000","--no-access-log","--no-server-header","--no-proxy-headers"]

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS proxy
COPY --chmod=644 deploy/Caddyfile /etc/caddy/Caddyfile
COPY --chown=10001:10001 web/dist /srv
RUN mkdir -p /data /config && chown -R 10001:10001 /data /config && chmod -R a+rX /srv
USER 10001:10001
