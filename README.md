# Character Creator

A private web app for creating and levelling up D&D 5e (2024) characters, linked to char-sheet. Non-commercial,
for personal use. Production: https://cc.kimse.me.

What is decided: `context/project.md`. What is next: `context/roadmap.md`. How it is built: `context/architecture.md`.
How it is deployed: `context/deploy.md`.

## Dev setup

Only Docker is needed:

```
docker build -t cc-dev docker/dev
docker compose up -d --wait dev
docker compose exec dev npm ci
docker compose exec -d dev bash -c "node server.js > .tmp/server.log 2>&1"   # http://localhost:3100
docker compose exec dev npx vitest run                                      # the tests
```

The dev app talks to a char-sheet running on this PC (`CHARSHEET_URL`, default `http://host.docker.internal:3000`).

How the project is organized (GOTCHA framework): `CLAUDE.md`.

## License

Business Source License 1.1: free for any non-commercial use; commercial use needs a written license from the
author. It changes to Apache 2.0 on 2030-12-11. See [LICENSE](LICENSE). Fonts, npm packages and the game rules keep
their own licenses: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
