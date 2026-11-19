# Written by Irmak Hakman — 2026-11-19 15:30
# Dev environment for a machine that has only Docker (this Windows PC + Docker Desktop): Node.js for the app,
# Python 3 + venv for tools/, git and sqlite3. Base image mirrors args/app.yaml "dev:".
# Build it with: docker build -t cc-dev docker/dev

FROM node:22.12.0-bookworm

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends         git openssh-client ca-certificates curl less         python3 python3-venv python3-pip         sqlite3 build-essential     && rm -rf /var/lib/apt/lists/*

# The repo is bind-mounted from the host: trust it, and never convert line endings.
RUN git config --system --add safe.directory '*'     && git config --system core.autocrlf false

COPY entrypoint.sh /usr/local/bin/cc-dev-entrypoint
RUN chmod +x /usr/local/bin/cc-dev-entrypoint

WORKDIR /work
ENTRYPOINT ["cc-dev-entrypoint"]
CMD ["sleep", "infinity"]
