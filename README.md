# routiva-backend

Node + TypeScript + Express + Prisma (PostgreSQL) API for Routiva, a habit tracker with streaks and XP.

## Setup
```bash
cp .env.example .env          # set JWT_ACCESS_SECRET
docker compose up -d          # local Postgres
npm install
npx prisma migrate dev --name init
npm run dev                   # http://localhost:4000
npm test
```

## API
| Method | Path | Notes |
|---|---|---|
| POST | /auth/register | `{email,password,name,timezone?}` -> user + tokens |
| POST | /auth/login | -> user + tokens |
| POST | /auth/refresh | `{refreshToken}`; single-use rotation, reuse revokes the whole family |
| POST | /auth/logout | `{refreshToken}`; revokes the family |
| GET/PATCH | /me | profile, totalXp, level progress |
| GET/POST | /habits | list (with streaks) / create `{title,description?,scheduleDays?}` |
| GET/PATCH/DELETE | /habits/:id | DELETE archives |
| POST | /habits/:id/completions | `{date?}` (defaults to today in user's timezone; backfill up to 7 days) |
| DELETE | /habits/:id/completions/:date | undo, XP refunded |
| GET | /habits/:id/completions | history |

Send `Authorization: Bearer <accessToken>` on everything except /auth/*.

## Rules
- `scheduleDays`: 0 = Sunday ... 6 = Saturday.
- Streak = consecutive *scheduled* days completed. Unscheduled days never break it; a scheduled day still pending today doesn't break it yet; completions on unscheduled days don't extend it.
- Streaks are computed from completion history on read (never stored), so they can't go stale. Changing a habit's schedule recalculates its streak against the new schedule.
- XP: 10 per completion, plus one-time bonuses when a completion crosses a streak of 7 (+50), 30 (+200), 100 (+500), 365 (+1000). Level n starts at 100*(n-1)^2 total XP.
