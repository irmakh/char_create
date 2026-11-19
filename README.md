# Character Creator

A private web app for creating and levelling up D&D 5e characters. Non-commercial, for personal use.

Status: project setup only; no app yet. See `context/project.md` and `context/roadmap.md`.

## Dev setup

Only Docker is needed:

```
docker build -t cc-dev docker/dev
docker compose up -d --wait dev
docker compose exec dev .venv/bin/python tools/memory/memory_read.py --format markdown
```

How the project is organized (GOTCHA framework): `CLAUDE.md`.
