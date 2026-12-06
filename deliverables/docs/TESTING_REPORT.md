# MALAMAL 365 — Automated Testing Report

## Test Coverage Summary
Automated tests in `tests/malamal.test.ts` verify:
1. **Ludo Server Engine**: Yard launch restricted to rolling 6, safe star immunity, opponent capture reset, and home win detection.
2. **Chess Rules Engine**: Initial 20 legal opening moves, checkmate detection, and bot evaluation.
3. **HMAC Receipt Integrity**: Signed coin settlement verification and rejection of tampered coin amounts.
4. **Fantasy Cricket Validator**: Rejects squads exceeding 100 credits or missing mandatory roles; validates valid 11-player XI.
5. **Arcade Anti-Cheat**: Rejects impossible score rates and logs critical security alerts.
6. **Daily Reward Cooldown**: Enforces 24-hour cooldown per user ID.
7. **Firestore Security Rules Lint**: Zero errors reported by `@firebase/eslint-plugin-security-rules`.
