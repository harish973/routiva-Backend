# Architecture

```
Client (Ionic/Angular, later) --HTTPS--> Express API (/api/v1) --Prisma--> PostgreSQL
                                           |- routes/      HTTP, validation (zod), response envelope
                                           |- services/    transactions: completion/XP/achievements/challenges
                                           |- lib/         pure, unit-tested logic: schedule, streak, analytics, xp, achievements
                                           '- middleware/  auth, error handling
```
Business rules live in `src/lib` as pure functions (no I/O) so they are fast to test; routes stay thin.

## ER diagram
```mermaid
erDiagram
  User ||--o| UserSettings : has
  User ||--o{ Habit : owns
  User ||--o{ HabitCategory : owns
  User ||--o{ HabitCompletion : records
  User ||--o{ RefreshToken : has
  User ||--o{ PasswordResetToken : has
  User ||--o{ XpTransaction : earns
  User ||--o{ UserAchievement : unlocks
  User ||--o{ ChallengeParticipant : joins
  HabitCategory ||--o{ Habit : groups
  Habit ||--o{ HabitCompletion : "completed on"
  Challenge ||--o{ ChallengeParticipant : has
```
Uniqueness: `HabitCompletion(habitId, completedOn)`, `UserAchievement(userId, code)`, `ChallengeParticipant(userId, challengeId)`, `HabitCategory(userId, name)`, token hashes.

## Endpoints (`/api/v1`)
auth: register, login, refresh, logout, forgot-password, reset-password, me · users: GET/PATCH/DELETE me · categories: CRUD · habits: CRUD(+archive), `POST :id/complete`, `DELETE :id/completions/:completionId`, `GET :id/completions` · calendar: `GET ?month=`, `GET :date` · dashboard: summary, today, weekly · analytics: overview, weekly, monthly, streaks · gamification: profile, achievements, challenges, `POST challenges/:id/join`, rewards · settings: GET/PATCH.

## Deliberate deviations from the original brief
- Express instead of NestJS (your decision). Same layering, no DI container.
- Fewer tables: schedule fields and reminder config live on `habits`; levels are derived from total XP; the achievement catalogue is code (`src/lib/achievements.ts`) with unlocks stored per user; `user_profiles` is merged into `users`.
- Single combined `/auth/me` and `/users/me` both exist as requested.

## Status
Verified: 39 unit tests (schedules incl. weekly/monthly/start-end, streaks, XP/levels, analytics, achievements).
**Not yet verified** (the build sandbox cannot download Prisma's engines): `prisma generate`/`validate`, migrations, and every route/service that touches the database, including concurrency and the auth flows. Run `npm install && npx prisma migrate dev --name init && npm run lint && npm test` locally or let CI do it, and fix anything it reports.
Not implemented yet: committed migration files, API/integration tests against Postgres, ESLint, real email transport, push-notification delivery (reminder times are stored; scheduling is a client concern for local notifications), data export endpoint, deployment config.
