# TechSync backend — how it works and why

This is the working reference for the server: what runs, in what order, and the
reason each rule exists. It describes code that is in the repository; when the two
disagree, the code is wrong and this file says which rule it broke.

Sources of truth it defers to, and never replaces:

| Question | Answer lives in |
|---|---|
| Tables, columns, types, status values | `docs/schema/TechSync_Schema_Functionality_Report.md` §3.11, §3.12, §3.12.2 |
| Constraints `C01`–`C32`, triggers `T1`–`T7` | same, §7 |
| Endpoints and their request/response shapes | `PLAN.md` §4, then `docs/api/CONTRACT.md` |
| Why a design choice was made | `DECISIONS.md` |

---

## 1. Scope of this document

Built as of **D-089** (2026-12-15) — Hashem's lane complete; the W8 hand-in
pass is D-090:

| Piece | State |
|---|---|
| `db/scripts/` — create, migrate, seed, reset, test runners | done |
| Migrations `001`–`004`: `users`, `staff`, `customers`, `companies`, `technicians`, `technician_skills`, `technician_qualifications` | done |
| Migrations `005`–`009`: `family_links`, `staff_manages_user`, `assets`, `vehicles`, `household_assets`, `categories`, `services`, `parts`, `company_parts`, `technician_slots` (C07–C09, C28; D-082) | done |
| `017_procedures.sql`: all nine `sp_*` (`sp_register_user` … `sp_respond_booking`) | done (D-086) |
| `018_triggers.sql`: T1–T7 | done (D-086) |
| `020_fix_award_points.sql`: `sp_award_points` replaced, its five-star streak loop corrected | done (D-093) |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | done |
| `PUT /me`, `PUT /me/password` | done |
| `GET /health` | done |
| CORS (`CLIENT_ORIGIN` allowlist, credentials off) | done (D-088) |
| Money path: `GET /services`, `GET /technicians`, `GET /technicians/:id`, `POST /requests`, `GET /requests/mine`, `GET /requests/:id`, `PATCH /requests/:id` (cancel), `POST /bids/:id/accept`, `POST /requests/:id/pay`, `POST /reviews`, `GET /payments/mine`, `GET /orders/mine` | done (D-088); the CONTRACT sections are marked Confirmed |
| Technician lane: `GET/POST/DELETE /technicians/me/slots`, `GET/PUT /me/technician`, `GET /requests/open`, `POST /requests/:id/bids`, `POST /requests/:id/accept|decline`, `PATCH /jobs/:id/status`, `POST /jobs/:id/invoice`, `GET /parts`, `POST /orders`, `GET /me/stats` | done (D-089); the CONTRACT sections are marked Confirmed. Hashem's lane (26 endpoints incl. auth/me) is complete; company/staff/support/chat/gamification/reports are Youssef's (PLAN.md §10.2) |
| Company lane (Youssef's, built by Moaz, D-091): `GET/PUT /companies/me`, `GET/PUT /companies/me/inventory`, `POST /companies/me/parts`, `GET /companies/me/orders`, `PATCH /companies/me/orders/:id` (settles the payment, payout bonus, stock back on cancel), `GET/POST /companies/me/technicians`, `GET /companies/me/reviews`, `GET /companies/me/sales` | done (D-091); CONTRACT "Company" is Confirmed |
| Migrations `010`–`016`: `service_requests`, `request_events`, `bids`, `orders`, `order_items`, `payments`, `invoices`, `reviews`, `chat_sessions`, `messages`, `badges`, `user_badges`, `point_rules`, `points_ledger`, `tiers`, `challenges`, `user_challenges`, `rewards`, `redemptions`, `support_tickets`, `disputes`, `audit_logs`, `notifications` (C10–C27, C29–C32; D-085) | done — **all 40 relations** |
| Points (Youssef's lane, built by Moaz, D-094): `GET /me/points`, `GET /me/badges`, `GET /leaderboard`, `GET /challenges`, `POST /challenges/:id/join`, `GET /rewards`, `POST /rewards/:id/redeem` (`routes/gamification.routes.js`, `services/points.service.js`); each read runs `sp_award_points` first | done (D-094); CONTRACT "Points and badges" is Confirmed |
| Chats (Youssef's lane, built by Moaz, D-095): `GET/POST /chats`, `GET/POST /chats/:id/messages`, `PATCH /chats/:id` (`routes/chats.routes.js`, `services/chats.service.js`); T6 numbers messages, the pair's open session is found under an advisory lock | done (D-095); CONTRACT "Chats" is Confirmed |
| Notifications (D-106): `GET /me/notifications`, `PATCH /me/notifications/:id`, `POST /me/notifications/read-all` (`routes/notifications.routes.js`, `services/notifications.service.js`); rows written by the 017 procedures, `sp_award_points` (021) and `POST /requests/:id/bids` | done (D-106); CONTRACT "Notifications" is Confirmed |
| Staff and Support (Youssef's lane, built by Moaz, D-096): `GET /staff/users`, `PATCH /staff/users/:id`, `POST /staff/admins` (`sp_create_admin`), `GET /staff/payments`, `GET/PATCH /staff/disputes`, `GET /staff/audit`, `GET /support/users/:id`, `GET /support/requests`, `GET/PATCH /support/tickets`, and the rule builder's CRUD `/staff/rewards`, `/staff/badges`, `/staff/challenges` (`routes/staff.routes.js`, `services/staff.service.js`, `services/staffPoints.service.js`) | done (D-096); CONTRACT "Staff" and "Staff: points rules" are Confirmed |
| `019` views: the eleven `v_rep_*` of `PLAN.md` §3.3, served by `GET /reports`, `/reports/managerial/:key`, `/reports/detailed/:key` | done (D-092); CONTRACT "Reports" is Confirmed |
| Reference seed `db/seed/001_reference.sql` (categories, services, parts, badges, tiers, challenges, rewards; 0 point_rules) | done (D-087) |
| Demo seed `db/seed/demo.mjs`: the fake API's `seed()` loaded into the real tables (keys remapped through the catalog's foreign keys, reference rows matched by natural key), plus the rows `PLAN.md` §3.4 counts beyond it; `server/test/seed.test.js` checks the counts | done (D-097) |

Every endpoint of `PLAN.md` §4 is served, and the demo seed loads (D-091–D-097).

---

## 2. The path of a request

```
HTTP request
  │
  ├─ express.json()            parse the body, reject malformed JSON (400)
  │
  ├─ router                    routes/*.routes.js  — one router per PLAN.md §4 group
  │    ├─ requireAuth          Bearer token -> users row -> req.user (§5)
  │    ├─ requireType(...)     403 unless the account type is allowed (§5)
  │    └─ validate(schema)     zod -> req.body, or 422 { fields } (§4)
  │
  ├─ service                   services/*.service.js — the only place with SQL
  │    └─ withTransaction()    BEGIN … COMMIT / ROLLBACK when >1 table (§6)
  │
  ├─ db/pool.js                one pg.Pool, int8 and numeric parsed to numbers (§7)
  │
  └─ errorHandler              AppError or pg error -> { error: { message, fields } }
```

A concrete trace — `POST /auth/register` for a technician who named a company:

1. `validate(registerSchema)` picks the `technician` arm of the discriminated
   union, trims every string, lower-cases the email, drops blank optional text to
   `null`, and de-duplicates `skills` case-insensitively.
2. `auth.register` hashes the password with bcrypt (`BCRYPT_ROUNDS`, default 12).
3. `withTransaction` opens a connection and `BEGIN`.
4. `findCompanyTakingTechnicians` looks the named company up case-insensitively
   and requires `company_type IN ('technician_only','both')`. No match is a `422`
   with `fields.pending_company_name`, which rolls the whole transaction back —
   no half-made account exists to sign in with. On a match, its id becomes the
   procedure's `p_pending_company_id`: a request to join, not employment
   (D-031, D-086). The company later accepts through
   `POST /companies/me/technicians`, which moves it to `company_id`.
5. `sp_register_user(...)` inserts the `users` row, the subtype row (leaving
   `company_id` null — a technician is freelance until a company accepts them,
   D-031) and the skills/qualifications, and returns the new `user_id`. A UNIQUE
   violation here is the `409` the errors middleware names by constraint.
6. `COMMIT`, then `loadUser` re-reads the row and `toPublicUser` strips the hash.
7. `201 { token, user }`, where the token is a signed JWT carrying the id only.

---

## 3. Configuration

One `.env` at the repository root serves the server and the `db/scripts` runners.
`.env.example` documents every key; `.env` is gitignored and never printed.

| Key | Used for |
|---|---|
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | the development database |
| `PGDATABASE_TEST` | the suite's database; `db:test` drops and rebuilds only this one |
| `PORT` | the API port (4000 in `.env.example`) |
| `JWT_SECRET` | token signing; at least 32 characters, validated at startup |
| `JWT_EXPIRES_IN` | token lifetime, `7d` by default |
| `BCRYPT_ROUNDS` | hashing cost, 10–15, 12 by default |
| `DEMO_PASSWORD` | one password for every seeded account, hashed at seed time |
| `CLIENT_ORIGIN` | comma-separated CORS allowlist for browser origins; unset means only `http://localhost:5173` (D-088) |

`server/src/config/env.js` validates all of it with zod **before** the app is
built, so a missing password fails at startup with a sentence that says what to
fix. `NODE_ENV=test` switches the pool to `PGDATABASE_TEST` and refuses to start
if it is missing.

---

## 4. Errors

Every failure leaves as the same shape, because the client shows `message` as
written and puts each `fields[field]` under its input:

```json
{ "error": { "message": "That email is already in use.",
             "fields": { "email": "This email is already in use." } } }
```

| Status | Meaning | Raised by |
|---|---|---|
| `400` | the body was not valid JSON, or was too large | `express.json()`, translated in `middleware/errors.js` |
| `401` | not signed in, expired token, or a disabled account reading `/auth/me` | `middleware/auth.js` |
| `403` | signed in but the account type may not do this; a disabled account signing in | `requireType`, `auth.service.login` |
| `404` | no such endpoint, or no such row that belongs to the caller | `not-found.js`, services |
| `409` | a UNIQUE value is taken, or a delete is blocked by rows pointing at it | PostgreSQL `23505`, `23503` |
| `422` | the request breaks a rule the schema or the domain enforces | `validate()`, services, PostgreSQL `23514`, `23502`, `22P02` |

`middleware/errors.js` translates PostgreSQL errors by code, and for `23505` it
reads the constraint name to name the field:

| Constraint | Field |
|---|---|
| `uq_users_email` | `email` |
| `uq_users_phone_number` | `phone_number` |
| `uq_companies_company_name` | `company_name` |
| `uq_companies_registration_number` | `registration_number` |
| `uq_companies_tax_number` | `tax_number` |
| `uq_companies_website` | `website` |

An unlisted unique constraint still answers `409`, just without a field. Anything
that is not recognised becomes a `500` with a neutral message, and the real error
is logged server-side: the client never sees a stack trace or a SQL fragment.

---

## 5. Authentication

**Tokens.** A JWT whose payload carries one thing — the account id as `sub`.
Nothing else is trusted from the token, so a change to `user_type`, a company
link or `is_active` takes effect on the next request instead of when the token
expires. `POST /auth/logout` answers `204` and stores nothing: there is no
server-side session to revoke, and the client forgets the token either way.

**Every protected request** re-reads the account (`middleware/auth.js`):

1. `Authorization: Bearer <token>` → verify signature and expiry.
2. `SELECT` the `users` row joined to its subtype, so `req.user` is the full
   `User` shape of the contract.
3. A missing row, a bad token or a disabled account is a `401`.
4. `requireType('customer')` and friends answer `403` — the caller is known, the
   action is not allowed. `requireStaff()` accepts both `admin` and `support`,
   because one staff area serves both (D-059).

**Why `403` at login but `401` afterwards.** The contract is explicit in both
places: a disabled account that signs in gets `403` ("I know you, you may not
come in"), while `GET /auth/me` answers `401` so the client clears its token. The
two messages differ on purpose.

**Password storage.** bcrypt only. `users.hashed_password` has `CHECK
(char_length(...) >= 20)` (C03), so a code path that forgot to hash is rejected by
the database rather than stored. No response ever contains the column:
`toPublicUser` builds the object field by field instead of spreading the row.

---

## 6. Transactions

`withTransaction(work)` takes one client from the pool, runs `BEGIN`, hands the
client to `work`, then `COMMIT`s — or `ROLLBACK`s and rethrows. Services receive
that client as their `db` argument, so every statement in the unit of work uses
the same connection.

Three operations use it today:

| Operation | Why it needs one |
|---|---|
| `register` | the company-name lookup, the hashing done by the service, and `sp_register_user`'s `users` + subtype + skills inserts must all land or none |
| `updateMe` | `users` and, for a customer, `customers.preferred_language` |
| the money-path writes (Step 4–5) | a procedure call plus its surrounding checks/notifications are one unit |

`login` and the reads are single statements and use the pool directly.
`changePassword` verifies the current password in the service (so the 422
names its field) and then makes one `sp_change_password` call through the pool.

**Stored procedures (D-086).** Migration `017` defines all nine `sp_*` of
`PLAN.md` §3.2, because a migration is never edited once it has run on `main`
(PLAN.md §9 rule 5) and 017 therefore had to arrive complete. The services
pre-check the rules so errors can name their fields; the procedures re-check
them as a backstop and raise `23514`. `sp_award_points` is the points engine:
challenges first, badges to a fixed point, every ledger row's `rule_id` NULL
(D-075). Payment creation stays at checkout, not in `sp_accept_bid`, because
the method is chosen there (D-044); trigger T2 guards the amount either way.

---

## 7. Data access and types

- **Raw `pg`, no ORM** (W11). SQL lives in `services/`, never in `routes/` (§9
  rule 1). A router parses, authorises and answers; a service owns the queries.
- **`bigint` and `numeric` are parsed to JavaScript numbers once**, in
  `db/pool.js`, because the contract gives ids and amounts as numbers and the
  alternative is a `Number()` at every call site. The catch: a numeric sum above
  2^53 would lose precision; no amount in this system comes close.
- **Timestamps** stay `Date` objects and serialise to ISO strings.
- **Naming.** Every field the API returns is a report §3.12 column name. Where a
  derived name is needed (`direction`, `bonus`, `discount`), it is named in
  `CONTRACT.md` first.

---

## 8. Database rules and why they exist

The migrations implement the report's list exactly — no rule is added because it
seemed sensible, and none is skipped. Constraint names follow
`ck_<table>_<rule>`, `uq_<table>_<columns>`, `fk_<table>_<target>` so an error
message names the rule that refused the row.

Implemented so far:

| Rule | Table | Enforces |
|---|---|---|
| C01 | `users` | email and phone are unique — no shared logins |
| C02 | `users` | `user_type` is one of the four account types |
| C03 | `users` | the password column holds a bcrypt hash, not a password |
| C04 | `staff` | `role` is `admin` or `support`; they are one entity (§5 item 22) |
| C05 | `companies` | `company_type` is one of the three |
| C06 | `companies` | `company_name` (D-030) and the two registry keys are unique |
| C07 | `technician_slots` | `end_time > start_time` |
| C08 | `technician_slots` | `(technician_id, start_time)` is unique — the documented partial key |
| C09 | `technician_slots` | `EXCLUDE` — two slots of one technician cannot overlap (`btree_gist`, from `001`) |
| C28 | `family_links` | `customer_a_id < customer_b_id`, so a pair cannot be stored in both orders |
| C10 | `service_requests` | `slot_id` unique — the slot↔request 1:1, booked state derived |
| C11 | `service_requests` | `status`, `request_type`, `priority_level` in their §3.12.2 domains |
| C12 | `bids` | `proposed_price > 0` and `estimated_minutes > 0` |
| C13 | `bids` | partial unique index on `request_id` where `status = 'accepted'` |
| C14 | `orders` | `(order_id, company_id)` unique — the composite FK target |
| C15 | `orders` | `total_price >= 0` |
| C16 | `order_items` | PK `(order_id, part_id)`; composite FKs pin the line to the order's company and its listing |
| C17 | `order_items` | `qty > 0` and `unit_price_at_order >= 0` |
| C18 | `payments` | exactly one of `order_id`, `service_request_id` is set |
| C19 | `payments` | the payee always matches the subject |
| C20 | `payments` | `amount > 0`; `method` and `status` in their §3.12.2 domains |
| C21 | `reviews` | exactly one of the five subjects is set |
| C22 | `reviews` | `rating BETWEEN 1 AND 5` |
| C23 | `messages` | PK `(session_id, message_id)`; `sender_role IN ('i','r')`; content non-empty |
| C24 | `chat_sessions` | `initiator_id <> receiver_id` |
| C25 | `invoices` | `request_id` unique — one invoice per job |
| C26 | `badges` | `name`, `icon_url`, `criteria` each unique |
| C27 | `user_badges` | PK `(user_id, badge_id)` — one award per badge per user |
| C29 | `disputes` | at least one of `payment_id`, `request_id` is set |
| C30 | `points_ledger` | `DO INSTEAD NOTHING` rules on UPDATE/DELETE; T7 (018) raises as well |
| C31 | `rewards` | `point_cost > 0`, `discount_egp > 0`, `stock >= 0`; `applies_to` domain |
| C32 | `redemptions` | `(payment_id, user_id)` unique; fulfilled exactly when a payment is named |

Delete behaviour follows §7.3 per relation rather than one global rule. A subtype
row (`staff`, `customers`, `companies`, `technicians`) is a pure child of `users`
and goes with it; transactional tables point at `users` with `RESTRICT`, so an
account that has ever ordered, completed or earned cannot be deleted at all and is
disabled with `is_active` instead. `technicians.company_id` and
`pending_company_id` are `SET NULL`, so a company that disappears leaves its
technicians freelance — a state the model already allows.

Migrations `005`–`009` add the §7.3 pairs they create (`assets` owner and
`services` category `RESTRICT`; `vehicles`/`household_assets` subtype and
`technician_slots` `CASCADE`) and, for the pairs §7.3 does not name, the rules
recorded in **D-082**: `family_links` and `company_parts` are pure junction
children and `CASCADE` from both parents (sales history is protected by
`order_items`' `RESTRICT` to `parts` in `012`, not here), while
`staff_manages_user` is timestamped management history and `RESTRICT`s both
of its parents.

Migrations `010`–`016` add the remaining §7.3 pairs they create (`payments`
subjects, `bids`/`request_events` children, review contexts `SET NULL`,
`messages` session CASCADE, `points_ledger` user and `redemptions` payment
RESTRICT, `audit_logs` actor SET NULL, `notifications` user CASCADE) and, for
the pairs §7.3 does not name, the rules recorded in **D-085**: history and
evidence pairs `RESTRICT`, and the two nullable operational references
(`request_events.actor_user_id`, `support_tickets.assigned_staff_id`)
`SET NULL`.

Implemented by `018` (triggers raise `23514`, surfaced as 422; the services
pre-check the same rules for field-named messages): T1 recomputes
`orders.total_price` from its lines; T2 requires a payment's amount to equal
the accepted bid or the order total; T3 refuses a company/staff buyer; T4
refuses a self-review; T5 verifies the session a message's `sender_role`
names; T6 assigns the per-session `message_id` under an advisory lock; T7
raises on any `points_ledger` UPDATE/DELETE (C30's rules fire first for plain
statements). `017`'s nine procedures are proven, with T1–T7, in
`db/tests/procedures.test.sql`.

`019` (D-092) adds the eleven report views. A view takes no parameters, but every report takes `from`/`to` days, so the eight managerial views aggregate per UTC day (count, sum, min, max per group) and `services/reports.service.js` keeps the days in range and folds them: counts and sums add, min and max take the extreme, an average is sum / count. The three detailed views are one row per order line, request and ledger entry; `v_rep_points_ledger`'s running balance is a window over the whole ledger, so a date range never resets it. `db/tests/views.test.sql` proves each view on a fixture with known numbers.

---

## 9. Tests

`npm test` at the root runs three layers in order, and a red one stops the chain:

```
npm run check        db/tests/invariants.test.mjs    documents and migrations agree
npm run db:test      db/tests/*.test.sql             the schema matches the report
npm run server:test  server/test/*.test.js           the API works against PostgreSQL
```

**`npm run check`** parses the report and `PLAN.md` — never a copy of them — and
asserts: §3.11 and §3.12 list the same 40 relations with contiguous ids, every
table in `PLAN.md` §3.1 is in both, `PLAN.md` §3.2 names nine procedures,
`C01`–`C32` and `T1`–`T7` are all present, the migrations are numbered without a
gap, and `DECISIONS.md` ids are unique. This is the AGENTS.md §6 invariant suite.

**`db/tests/*.test.sql`** rebuild `techsync_test` from the migrations, then run
every file inside a transaction that is rolled back. Assertions are `DO` blocks
that `RAISE EXCEPTION`, so they behave the same under `npm run db:test` and under
`psql -v ON_ERROR_STOP=1 -f`. `schema.test.sql` checks both directions: every
expected column exists with the right type, **and** no column exists that §3.12
does not list. It also proves C02, C03, C06–C09, C10–C13, C16–C27, C28 and
C29–C32 reject what they should, rather than merely existing — including the
D-082/D-085 delete rules: `family_links` cascades with its customer,
`staff_manages_user` history and an asset's owner customer `RESTRICT`
deletion (`23001`, not `23503`, for an explicit `ON DELETE RESTRICT`), and
C30's rules turn a ledger UPDATE/DELETE into a no-op (T7, in `018`, raises as
well).

**`server/test/*.test.js`** run with `node --test` and `supertest` against
`techsync_test`, truncating the account tables between tests. They cover the whole
account story: sign-up for the three types, the company request, duplicate
values, missing fields, login, disabled accounts, `me`, editing details, changing
the password and logging out.

**Authorship.** `PLAN.md` §10.3 gives the test script for a lane to the lane's
peer, split by D-084: row 4a (Youssef's routes, written by Hashem) and row 4b
(Hashem's routes, written by Youssef). What is here is the harness plus smoke
coverage for the account routes, so the code can be proven while it is
written; the graded suites land in `routes.hashem.test.js` and
`routes.youssef.test.js` before the lanes they prove are approved.

---

## 10. Runbook

First time:

```powershell
# once, as a PostgreSQL superuser
psql -U postgres -c "CREATE ROLE techsync LOGIN PASSWORD 'techsync_dev_pw';"
psql -U postgres -c "CREATE DATABASE techsync_dev  OWNER techsync;"
psql -U postgres -c "CREATE DATABASE techsync_test OWNER techsync;"

copy .env.example .env      # then fill in PGPASSWORD and JWT_SECRET

npm install                 # root: pg, bcryptjs for the runners
npm --prefix server install
npm run db:create           # verifies both databases exist
npm run db:migrate
npm test
npm run dev                 # http://localhost:4000/health
```

Daily:

| Command | Does |
|---|---|
| `npm run db:migrate` | applies any new `db/migrations/*.sql`, each in its own transaction |
| `npm run db:seed` | loads `db/seed/*.sql`, then `db/seed/demo.mjs` if present (D-087) |
| `npm run db:reset` | drops `public` in the dev database, migrates, seeds — the demo rehearsal |
| `npm run db:test` | rebuilds `techsync_test` and runs the SQL assertions |
| `npm run check` | the document invariants |
| `npm test` | all three layers |
| `npm run dev` | the API with `--watch` |

**Where the migration record lives.** `techsync_meta.schema_migrations`, not
`public`. `public` therefore holds exactly the 40 relations of the report and
nothing else, which keeps `\dt` and the schema assertions honest.

**The seed contract (D-087).** `npm run db:seed` runs in two phases: every
`db/seed/*.sql` in filename order, each in its own transaction (the reference
half, `001_reference.sql`, is idempotent — natural-key guards, safe to re-run);
then, if `db/seed/demo.mjs` exists, the runner dynamic-imports it and calls
its default export with the connected client — `export default async function
seed(client)` — inside one runner-owned transaction. The demo module must not
COMMIT or ROLLBACK itself; it reads `DEMO_PASSWORD` from the environment and
`bcrypt`-hashes it at seed time, so no plaintext or reusable hash is ever
committed. The runner refuses to start phase 2 when `DEMO_PASSWORD` is unset,
with the fix named in the error. Verified against a throwaway probe module
(insert landed, guard fired); the probe was deleted. The real demo seed
landed with D-097 and follows this contract.

**Checked on PostgreSQL 18.7.** `PLAN.md` names 16 as the version; nothing in the
schema uses syntax that 16 lacks, and the two extensions it needs (`pg_trgm`,
`btree_gist`) ship with both.
