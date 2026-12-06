# MALAMAL 365 — Production Deployment Guide

## 1. Containerized Stack (Docker Compose)
Configure `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `SESSION_SECRET` in your secrets manager, then run:
```bash
cd deliverables/docker
docker compose up -d --build
```

## 2. Security Checklist
- Enforce HTTPS/WSS (`usesCleartextTraffic="false"` on Android).
- Keep `SESSION_SECRET` / HMAC keys exclusively in server environment secrets.
- Review and deploy `firestore.rules` before opening production traffic.
- Confirm virtual coin balances remain strictly non-transferable and non-redeemable.
