# TechSync

A maintenance-services marketplace (book or post a repair, bid, escrow payment,
invoice, review) built as a PERN application: **PostgreSQL · Express · React
(Vite)**. Team 15, Cairo University — Computer Engineering.

Start here, then follow the trail:

| Question | Document |
|---|---|
| What are we building, in what order, and who owns it? | `PLAN.md` (§3 objects, §4 endpoints, §7 waves, §10 lanes) |
| What is the data model, exactly? | `docs/schema/TechSync_Schema_Functionality_Report.md` (§3.12 column contract, §3.12.2 domains, §7 rules) |
| How does the backend work and why? | `docs/backend/ARCHITECTURE.md` |
| What does the API promise the client? | `docs/api/CONTRACT.md` (**Confirmed** sections are binding) |
| Why was each choice made? | `DECISIONS.md` (append-only) |
| Who did what? | `WORKLOAD.md` |

The working rules for every contributor (and agent) are in `AGENTS.md` — read
it before touching anything. In short: the documents above are the source of
truth, code that disagrees with them is a bug, and every change updates the
documents in the same pull request.

## Prerequisites

- Node.js ≥ 20.19 (the server loads the root `.env` with `process.loadEnvFile`)
- PostgreSQL 16+ (developed and verified on 18.7; nothing used needs more than 16)
- npm

## Setup

```powershell
# once, as a PostgreSQL superuser (role can be any name; .env carries it)
psql -U postgres -c "CREATE ROLE techsync LOGIN PASSWORD '...';"
psql -U postgres -c "CREATE DATABASE techsync_dev  OWNER techsync;"
psql -U postgres -c "CREATE DATABASE techsync_test OWNER techsync;"

copy .env.example .env        # fill in PGPASSWORD, JWT_SECRET (>= 32 chars), DEMO_PASSWORD

npm install                   # root: pg + bcryptjs for the db runners
npm --prefix server install   # server dependencies
npm --prefix client install   # client dependencies

npm run db:create             # both databases exist and are reachable
npm run db:reset              # drop dev schema -> migrate 001..018 -> reference seed
npm test                      # docs invariants + SQL suites + API suite
npm run dev                   # API on http://localhost:4000  (check /health)
npm --prefix client run dev   # client on http://localhost:5173
```

The client runs against its MSW fake API by default (`client/src/mocks/`).
To point it at the real server, set `VITE_API_MOCKS=off` and the API URL in
`client/.env.local` (see `docs/api/BACKEND_HANDOFF.md`).

## Environment

One `.env` at the repository root serves the server and the `db/scripts`
runners (`.env.example` documents every key; `.env` is gitignored and holds
secrets — never commit it, never paste it into a pull request).

| Key | Purpose |
|---|---|
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` | PostgreSQL connection |
| `PGDATABASE` / `PGDATABASE_TEST` | dev database / the database the suites rebuild |
| `PORT` | API port (4000) |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS` | auth |
| `DEMO_PASSWORD` | hashed at seed time for every demo account; never stored in the repo |
| `CLIENT_ORIGIN` | comma-separated CORS allowlist; unset = `http://localhost:5173` only |

## Commands

| Command | Does |
|---|---|
| `npm run check` | document invariants: 40 relations in the report, C01–C32, T1–T7, nine procedures, migration numbering, unique decision ids |
| `npm run db:create` | verify both databases exist |
| `npm run db:migrate` | apply pending `db/migrations/*.sql` (tracked in `techsync_meta`, not `public`) |
| `npm run db:seed` | load `db/seed/*.sql`, then `db/seed/demo.mjs` if present (see `ARCHITECTURE.md` §10) |
| `npm run db:reset` | drop + migrate + seed the dev database — the demo rehearsal |
| `npm run db:test` | rebuild `techsync_test` and run every `db/tests/*.test.sql` in a rollback |
| `npm run server:test` | API suites (`node --test` + supertest) against `techsync_test` |
| `npm test` | all three layers, in order |
| `npm run dev` / `npm start` | the API (watch mode / plain) |
| `npm run e2e` | the money spine clicked through the client against the running API (`e2e/money-spine.mjs`) |
| `npm run e2e:walk` | every page of each demo account's area, read-only, against the running API |
| `npm run e2e:parity` | the same requests to the fake API and the server, answers compared |
| `npm run schema:pdf` | the Database Schema Report and the ER diagram as PDFs in `TechSync_Schema/` (not committed), with the diagrams rendered from `docs/schema/diagrams/*.drawio`: needs Edge or Chrome (`docs/schema/build/`, D-108, D-109) |
| `npm run schema:diagrams` | regenerates the `.drawio` diagrams from the ER model and the dev database, overwriting hand edits; tidy them in VS Code's Draw.io Integration extension, then run `schema:pdf` (D-109) |

## Accounts and the demo

There is exactly one account type set (report §5 item 14): **customer,
technician, company, staff** (admin/support are staff roles). Sign up through
`/auth/register` (staff accounts are created by an admin via
`POST /staff/admins`, never self-registered). The first administrator is
seeded by the demo seed; every later admin goes through `sp_create_admin`.

The demo business seed (`db/seed/demo.mjs`, D-097) loads the fake API's own
demo data, the same people, jobs, orders and chats the client shows with mocks
on, plus the rows `PLAN.md` §3.4 counts beyond it. Every demo account signs in
with the password from `DEMO_PASSWORD`, hashed at seed time, so no password
exists in this repository. The sign-in page's demo accounts are
`mariam.elsayed@techsync.test` (customer), `ahmed.mostafa@techsync.test`
(technician), `hany@deltaautocare.test` (company) and
`nour.hassan@techsync.test` (admin); `karim.adel@techsync.test` and
`dina.samir@techsync.test` are the support staff.

## What is implemented

- **Database**: all 40 relations (migrations `001`–`016`), constraints C01–C32,
  triggers T1–T7 (`018`), indexes per report §7.4.
- **Procedures**: all nine `sp_*` (`017`) — the write path for registration,
  availability, admin creation, points, booking/bid responses, orders and job
  completion. The points engine (`sp_award_points`) grants badges and pays
  challenges; points are spent on reward discounts (D-075/D-076).
- **API (Hashem's lane, 26 endpoints)**: auth + `/me`, catalog, technician
  search/profiles, the full job loop (post/book → bid → accept → escrow →
  start → invoice → complete → review), parts and orders, history, stats.
- **API (Youssef's lane, built by Moaz, D-091–D-096)**: company, staff and
  support, the points rule builder, chats, points/badges/leaderboard/
  challenges/rewards, and the reports over the eleven `019` views. Every
  endpoint of `PLAN.md` §4 is served, and every CONTRACT section is Confirmed.
  See `docs/backend/ARCHITECTURE.md` §1 for the live table.
- **Seed**: the reference seed and the demo seed (D-097), which loads the fake
  API's demo data, so the client looks the same against the server.
- **Frontend**: complete against the fake API (all four areas); the client
  follows `CONTRACT.md`, whose **Confirmed** sections the server now answers.

Notifications (D-106, closing Q-014): a bell in the header of every area lists
what the procedures and the bid endpoint wrote, from `GET /me/notifications`.
Nothing of `PLAN.md` §4 is left to build. Both graded peer suites exist:
`server/test/routes.hashem.test.js` (D-098) and
`server/test/routes.youssef.test.js` (D-103). The end-to-end checks are in
`e2e/` (D-102).

## Tests

Three layers (`npm test`): document invariants, SQL assertion suites
(`db/tests/*.test.sql`, each rolled back), and API suites
(`server/test/*.test.js`, against `techsync_test` only — they truncate the
account tables between tests). Per `PLAN.md` §10.3 the graded suite for each
lane is written by that lane's peer; what is in the repository today is the
harness plus the lane owner's coverage, which the peer suite extends.

End to end (`e2e/`, D-102; not part of `npm test`, because it needs both servers
running): `npm run db:reset`, `npm run dev`, then the client with the fake API
off: `VITE_API_MOCKS=off VITE_API_URL=http://localhost:4000 npm --prefix client run dev`.
`npm run e2e` then drives headless Edge or Chrome (set `BROWSER` if it is not in
the default place) through post → bid → accept → escrow → start → invoice →
complete → review as Mariam and Ahmed, and checks the database afterwards.
`npm run e2e:walk` opens every page of the four demo areas. `npm run e2e:parity`
compares the server with the fake API request by request. `E2E_APP_URL` and
`E2E_API_URL` point the scripts elsewhere. The spine and parity add rows, and
`npm run db:reset` restores the demo.
