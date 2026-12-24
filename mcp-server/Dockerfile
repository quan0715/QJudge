FROM python:3.11-slim

WORKDIR /app

# Install exactly the versions tested in uv.lock.
ENV UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH"
COPY mcp-server/pyproject.toml mcp-server/uv.lock ./
RUN python -m pip install --no-cache-dir "uv>=0.9,<0.10" && \
    uv sync --locked --no-dev --no-cache

COPY mcp-server/ .

RUN useradd --create-home --shell /bin/bash appuser
USER appuser

EXPOSE 9000

CMD ["python", "server.py"]
