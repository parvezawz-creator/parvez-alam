# MALAMAL 365 Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User email addresses and private account statuses live in `/users/{uid}` and are readable only by the owning user or an admin. Public leaderboards read exclusively from `/publicProfiles/{uid}` which contains zero PII.
2. **Non-Self-Assigned Roles**: On user registration (`/users/{uid}` create), `role` must be `'player'` and `status` must be `'active'`. Only verified admins (`isAdmin()`) can create/modify `/admins/{uid}` or promote roles.
3. **Bounded Welcome Wallet**: On initial wallet creation (`/wallets/{uid}`), `coinBalance` is capped at `1000`, `bonusCoins` at `250`, and `promoCoins` at `100` to prevent client-side infinite coin minting.
4. **Immutable Audit Ledger**: `/coinTransactions/{txId}` records are append-only; updates and deletes are strictly forbidden (`allow update, delete: if false`).
5. **Admin-Only Configuration & Broadcasts**: `/gameConfigs/{gameId}` and `/notifications/{notifId}` can only be created or modified by verified admins (`isAdmin()`).
6. **Terminal Match State Locking**: Once a match reaches `'completed'` or `'cancelled'`, non-admin clients cannot mutate its `winnerUid`, `status`, or `potCoins`.
7. **Master Gate on Tournament Entries**: `/tournaments/{tournamentId}/entries/{uid}` creation validates via `get()` that the parent tournament exists and has `status == 'open'`.
8. **Temporal & Path Integrity**: All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars) and timestamps match `request.time`.
9. **Support Ticket Privacy & Moderation**: `/supportTickets/{ticketId}` is readable only by the ticket creator (`userId == request.auth.uid`) or verified admins (`isAdmin()`). Players cannot forge `adminReply` or reopen resolved tickets; only admins can post replies or change status to `in_progress`.
10. **Immutable Shared Pool Bets**: `/livePoolBets/{betId}` contains zero PII, requires `userId == request.auth.uid` on create with bounded `stake` (`10..5000`) and valid `gameId`/`pick` enums, and forbids updates/deletes (`allow update, delete: if false`).
11. **Bounded Room-Code Ludo Sync**: `/ludoRooms/{roomCode}` bounds `playerUids` (`size() <= 4`), validates `hostUid == request.auth.uid` on create, allows signed-in users to join only when `status == 'waiting'` and `playerUids.size() < maxPlayers`, allows only seated players to mutate turns/state while `status != 'completed'`, and forbids deletion.
12. **Admin-Only UPI Receiving Configuration**: `/platformSettings/upiConfig` can be created or updated exclusively by verified admins (`isAdmin()`) with a valid UPI handle and bounded limits; signed-in players only have read access (`get`).
13. **Tamper-Proof UPI Deposit & Withdrawal Requests**: `/paymentRequests/{requestId}` is readable only by the owning player (`userId == request.auth.uid`) or `isAdmin()`. Players can only create `'pending'` requests matching their own `uid` (deposit requires 6+ char UTR; withdrawal requires a valid UPI ID and deducts balance via negative `'withdrawal_hold'`). Only `isAdmin()` can transition a `'pending'` request to `'approved'` or `'rejected'`, locking terminal states against double credits or double refunds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Escalation on Signup**: `POST /users/{uid}` with `{"role": "super_admin", "status": "active", ...}` -> `PERMISSION_DENIED`.
2. **Infinite Coin Minting on Wallet Create**: `POST /wallets/{uid}` with `{"coinBalance": 99999999, ...}` -> `PERMISSION_DENIED`.
3. **Cross-User Wallet Theft**: User A attempts `UPDATE /wallets/{userB}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `UPDATE /publicProfiles/{uid}` with extra field `{"isVerifiedAdmin": true}` -> `PERMISSION_DENIED`.
5. **Transaction History Tampering**: User attempts `UPDATE` or `DELETE /coinTransactions/{txId}` -> `PERMISSION_DENIED`.
6. **Unverified Email Spoof**: Request with `email: "parvezawz@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
7. **PII Scraping List Query**: User A runs `LIST /users` -> `PERMISSION_DENIED` (list restricted to `isAdmin()`).
8. **Unauthorized Game Config Tampering**: Non-admin attempts `UPDATE /gameConfigs/ludo` to set `rewardMultiplier: 100` -> `PERMISSION_DENIED`.
9. **Post-Completion Match Hijack**: Player attempts `UPDATE /matches/{matchId}` when `existing().status == 'completed'` -> `PERMISSION_DENIED`.
10. **Closed Tournament Entry**: Player attempts `CREATE /tournaments/{tid}/entries/{uid}` when parent tournament `status == 'completed'` -> `PERMISSION_DENIED`.
11. **ID Poisoning Attack**: Attempt write to `/matches/AAAA... (2KB string)` -> `PERMISSION_DENIED` via `isValidId()`.
12. **Fake System Notification**: Non-admin creates `/notifications/{id}` with `targetUid: 'ALL'` -> `PERMISSION_DENIED`.
13. **Support Ticket Spoof / Cross-User Read**: User A attempts `CREATE /supportTickets/{id}` with `userId: userB` or `adminReply: "Refunded"`, or `LIST /supportTickets` without `userId == request.auth.uid` -> `PERMISSION_DENIED`.
14. **Forged Pool Bet Identity / Stake**: User A attempts `CREATE /livePoolBets/{id}` with `userId: userB`, `stake: 999999`, or `UPDATE /livePoolBets/{id}` -> `PERMISSION_DENIED`.
15. **Unauthorized Ludo Room State Hijack**: Non-seated user attempts `UPDATE /ludoRooms/{roomCode}` on an `'active'` or `'completed'` match, or overwrites `hostUid` -> `PERMISSION_DENIED`.
16. **Self-Approved Deposit / Fake Deposit Credit**: Player attempts `CREATE /paymentRequests/{id}` with `status: "approved"`, `UPDATE /paymentRequests/{id}` to approve their own deposit, or `CREATE /coinTransactions/{txId}` with `type: "deposit_credit"` -> `PERMISSION_DENIED`.
17. **Unauthorized Admin UPI Hijack**: Non-admin player attempts `UPDATE /platformSettings/upiConfig` to redirect deposits to their personal UPI ID -> `PERMISSION_DENIED`.

