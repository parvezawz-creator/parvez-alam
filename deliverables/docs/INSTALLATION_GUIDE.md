# MALAMAL 365 — Installation & Development Guide

## Prerequisites
- Node.js 22+
- Flutter SDK 3.24+ (for Android/iOS mobile builds)
- Docker & Docker Compose (for PostgreSQL 16 + Redis 7 production stack)

## 1. Web & Full-Stack Server Setup
```bash
npm install
npm run dev
```
The Express + WebSocket + Vite server starts on `http://0.0.0.0:3000`.

## 2. Running Automated Tests & Security Checks
```bash
npm test
npm run lint
npx eslint firestore.rules
```

## 3. Flutter Mobile App (Android & iOS)
```bash
cd deliverables/flutter_app
flutter pub get
flutter run
```
