# MALAMAL 365 — Multi-Platform System Architecture

## 1. Platform Overview
MALAMAL 365 is a server-authoritative virtual-coin entertainment ecosystem supporting Android, iOS, responsive Web, and a dedicated multi-role Admin Console. All coins are strictly non-transferable entertainment credits with zero monetary value or cash redemption.

## 2. Folder Structure
- `server.ts` — Express + WebSocket (`ws`) server-authoritative game engine & API router
- `src/server/` — Firebase ID token verification, quiz answer bank, RNG commit-reveal, room manager, anti-cheat validators
- `src/games/` — 12 independent playable game modules (Ludo, Chess, Carrom, 8 Ball Pool, Fantasy Cricket, Cricket Live, Colour Arena, Number Pulse, Penalty Striker, Quiz Blitz, Neon Breaker, Tournaments)
- `src/views/` — Virtual Wallet, Leaderboard & Match History, Multi-Role Admin Dashboard, Architecture & Deliverables Explorer
- `deliverables/flutter_app/` — Flutter/Dart source for Android & iOS (`AndroidManifest.xml`, `Info.plist`, WebSocket client, Wallet controller)
- `deliverables/nextjs_web/` — Next.js App Router web scaffold
- `deliverables/nestjs_backend/` — Modular NestJS + Redis + WebSocket Gateway backend
- `deliverables/database/schema.sql` — Normalized PostgreSQL 16 DDL schema
- `deliverables/docker/` — Docker Compose stack (PostgreSQL 16, Redis 7, Node backend)
- `tests/` — Automated Vitest unit & integration test suite
