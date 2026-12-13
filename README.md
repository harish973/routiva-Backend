# HabitFlow backend

Node.js + TypeScript + Express + Prisma (PostgreSQL) REST API for HabitFlow, a habit tracker with schedule-aware streaks, XP, achievements and challenges.

## Quick start
```bash
cp .env.example .env            # set JWT_ACCESS_SECRET (16+ chars)
docker compose up -d            # local Postgres
npm install
npx prisma migrate dev --name init   # creates and applies the first migration - commit prisma/migrations/
npm run seed                    # challenges; add SEED_DEMO=true SEED_DEMO_PASSWORD=... for a demo user
npm run dev                     # http://localhost:4000
```
- API docs (Swagger UI): `http://localhost:4000/api/docs` · raw spec: `/api/openapi.json`
- Health: `GET /health`

## Scripts
`npm test` (unit tests) · `npm run lint` (typecheck) · `npm run build` · `npm run prisma:validate` · `npm run seed`

## API
Base path `/api/v1`. Success: `{ "data": ..., "meta"?: ... }`. Error: `{ "error": { "message", "details"? } }`. Send `Authorization: Bearer <accessToken>` on everything except `/auth/*` (except `/auth/me`) and `/health`. The full endpoint list is in Swagger and `docs/ARCHITECTURE.md`.

## Rules the code enforces
- **Schedules:** `DAILY`, `WEEKLY` (weekdays 0=Sun..6=Sat) or `MONTHLY` (days 1-31; day 31 falls on a short month's last day), with optional start/end dates.
- **Streaks** count scheduled occurrences, computed from history on read (never stored). Unscheduled days never break a streak; today's pending occurrence doesn't break it yet; "today" is the user's timezone.
- **Completion:** only on scheduled dates, not in the future, back-fill up to 7 days. One completion per habit per date (DB unique constraint; concurrent duplicates -> 409).
- **XP:** 10 per completion + one-time streak bonuses (7/30/100/365). Completion, XP ledger, achievements and challenge progress commit in one transaction. Undo reverses exactly the XP the completion awarded (negative ledger entry); already-granted achievements are kept.
- **Auth:** Argon2id passwords, 15-minute JWT access tokens, single-use rotating refresh tokens (reuse revokes the family), password reset tokens are hashed, single-use and expire; reset signs out all sessions. Rate limiting on all routes, stricter on `/auth`.
- **Ownership:** every query is scoped to the authenticated user; other users' records return 404.

## Known gaps
See `docs/ARCHITECTURE.md` ("Status").
