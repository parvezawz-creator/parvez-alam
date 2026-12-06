# MALAMAL 365 — REST & WebSocket API Documentation

## Authentication
All protected REST endpoints require `Authorization: Bearer <Firebase_ID_Token>`.
WebSocket connections upgrade on `/ws` and authenticate via `{ "type": "auth", "payload": { "token": "<idToken>" } }`.

## REST Endpoints
- `GET /api/health` — Returns live engine status and active room count.
- `GET /api/games` — Returns all 12 configured game modules and parameters.
- `GET /api/rounds/current` — Returns active 30s Colour Arena and Number Pulse commit-reveal round state.
- `GET /api/cricket/live` — Returns live T20 scoreboard, commentary, and Fantasy XI player pool.
- `POST /api/wallet/daily-reward` — Enforces 24h cooldown and issues signed +250 coin receipt.
- `POST /api/rounds/bet` — Validates stake and locks prediction on Colour/Number round.
- `POST /api/cricket/poll` — Locks free next-ball outcome call for live cricket match.
- `POST /api/quiz/start` & `POST /api/quiz/answer` — Server-authoritative quiz session without exposing answers to client.
- `POST /api/fantasy/submit` — Validates 11-player squad (100 credits, role quotas, C/VC) and scores match.
- `POST /api/arcade/start` & `POST /api/arcade/submit` — Tracks elapsed session duration and rejects impossible scores.
- `POST /api/match/settle` — Issues HMAC-SHA256 signed settlement receipt.
- `GET /api/admin/overview` — Admin-only live rooms and security audit feed.

## WebSocket Events (`/ws`)
- Client -> Server: `auth`, `room:create`, `room:matchmake`, `room:join`, `ludo:action`, `room:sync_state`
- Server -> Client: `auth:ok`, `room:state`, `rounds:tick`, `round:settled`, `cricket:update`, `security:log`, `error`
