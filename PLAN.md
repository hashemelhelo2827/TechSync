# TechSync — WEB BUILD PLAN (implementation phase)

**Stack:** PostgreSQL 16 · Express · React (Vite, JS) · Node 20 — PERN
**Source of truth for features:** `docs/schema/TechSync_Schema_Functionality_Report.md` §2.1–§2.7 (51 functionalities)
**Graded requirements:** `docs/requirements/DB_Project.pdf` p.6–7 → implementation = 75%, inside it:
user support 5% · functionality 50% (≥5 stored procedures: 3 simple + 2 complex) · reporting 10% (≥8 managerial + ≥3 detailed, rendered in GUI) · GUI 10%.
Also: ≥20 meaningful tuples in major tables, no hardcoded passwords, first admin seeded, admin creates admins, all DB access through the app.

---

## 1. Locked decisions

| ID | Decision |
|---|---|
| W1 | 4 user types: **Customer · Technician · Company · Staff** (Company absorbs Supplier; `company_type ∈ {technician_only, supplier_only, both}`). Satisfies the "2–4 user types" rule. |
| W2 | Staff = Admin + Support via `staff.role ∈ {admin, support}`. |
| W3 | Stored procedures are the write path for all multi-table operations (9 procs, ≥5 required). Reads use parameterized SQL views. |
| W4 | `messages.message_id` = per-session sequence + `sender_role CHAR(1) CHECK ('i','r')`. (Letter scheme kept, ordering fixed, no race.) |
| W5 | Slot ↔ request **1:1** strict; `is_booked` derived, never stored. |
| W6 | Money: `payments` table (escrow lifecycle), amount verified against accepted bid / order total by trigger. |
| W7 | Reviews support 5 subjects: **customer, technician, company, part (product), service** — 5 nullable FKs + `CHECK (exactly one non-null)`. |
| W8 | `reviewer_id` + optional `service_request_id`/`order_id` context. The subject is whichever of the five FKs is set — never a separate discriminator column. |
| W9 | Points/badges: badges and challenges as data + append-only ledger + tier derived from lifetime; points are spent on rewards (discounts at checkout, D-075). |
| W10 | UI English, seed data Egyptian and realistic. |
| W11 | Raw `pg` (no ORM). `bcryptjs` + `jsonwebtoken`. `zod` validation. `recharts` for charts. |
| W12 | Local Postgres + npm scripts; `.env` for credentials, including `DEMO_PASSWORD` for the seed. |
| W13 | One order, one company. `orders.company_id` is NOT NULL; a cart spanning several companies splits into one order per company at checkout. |

---

## 3. Database objects

### 3.1 Tables (core first)

| # | Table | Purpose |
|---|---|---|
| 1 | `users` | account supertype (`user_type`, email/phone UQ, password_hash, address, bio, is_active, is_verified) |
| 2 | `staff` | role admin/support, privilege, department_shift |
| 3 | `customers` | subtype (PK=FK), preferred_language |
| 4 | `technicians` | subtype, experience_years, is_active, company_id NULL (NULL = freelance; set only when the company accepts — D-031), pending_company_id NULL (company named at sign-up, awaiting acceptance — D-031), rating cache; skills and qualifications live in their own tables |
| 5 | `companies` | subtype, company_name UQ (D-030), registration/tax UQ, company_type, category, owner name, website |
| 6 | `technician_skills` | multivalued skill (technician_id, skill) |
| 7 | `technician_qualifications` | multivalued qualification (technician_id, qualification) |
| 8 | `family_links` | recursive customer → customer |
| 9 | `staff_manages_user` | Manage N:M |
| 10 | `assets` | owner_customer_id, brand, model, description |
| 11 | `vehicles` | plate UQ, make, year, fuel, mileage |
| 12 | `household_assets` | appliance_type, serial_number |
| 13 | `categories` | name, default_duration |
| 14 | `services` | category_id, name, base_price, estimated_duration |
| 15 | `parts` | name + spec (colour, weight, brand, model_number) |
| 16 | `company_parts` | **Supplies** + unit_price, stock_qty, reorder_level, is_listed |
| 17 | `technician_slots` | (technician_id, start_time) PK, end_time, is_blocked (booked state is derived, never stored) |
| 18 | `service_requests` | customer_id, asset_id, service_id, slot_id UQ, status, type, priority, budget, location |
| 19 | `request_events` | status history for "track progress" |
| 20 | `bids` | request_id, technician_id, proposed_price, duration, type, status (one accepted/request) |
| 21 | `orders` | company_id NOT NULL (one seller per order), placed_by_user_id (FK users; customer or technician only), total_price, status, delivery location, UNIQUE (order_id, company_id) |
| 22 | `order_items` | PK (order_id, part_id); company_id pinned to the order's company by two composite FKs; qty, unit_price_at_order |
| 23 | `payments` | escrow: order_id/request_id XOR, payer_user_id, payee_technician_id (service) or payee_company_id NOT NULL (order); one payment per order; amount, method, status |
| 24 | `invoices` | technician-submitted invoice per request |
| 25 | `reviews` | reviewer + 5-subject XOR + optional request/order context |
| 26 | `chat_sessions` | initiator_id, receiver_id, status |
| 27 | `messages` | (session_id, message_id), sender_role, content, is_read, created_at (the send time; report §3.12 row 27, Q-013) |
| 28 | `badges` | name, icon_url, criteria, category, metric, threshold, points_value, prerequisite_badge_id, tier |
| 29 | `user_badges` | earns + earned_date, points snapshot, source |
| 30 | `point_rules` | action, base_points, daily_cap, role, is_negative (no rows: points come from badges and challenges, D-075) |
| 31 | `points_ledger` | append-only delta, reason, source, expires_at |
| 32 | `tiers` | name, min_lifetime_points, privileges jsonb (left `{}`; tiers are standing only, D-075) |
| 33 | `challenges` / `user_challenges` | time-bound quests + progress |
| 34 | `rewards` / `redemptions` | rewards: name, point_cost, discount_egp, applies_to (services/orders/payouts), stock · redemptions: user, reward, redeemed_at, status, payment_id (D-075, D-076) |
| 35 | `support_tickets` | support/complaint + escalation |
| 36 | `disputes` | payment/job dispute + resolution |
| 37 | `audit_logs` | actor, action, entity, before/after (optional per TA edit 5) |
| 38 | `notifications` | award/tier/bid events |

Stretch (only if time): `audit_logs` full UI, chat attachments.

### 3.2 Stored procedures (`017_procedures.sql`) — 9 procs, ≥5 required

| # | Proc | Kind | Tables touched |
|---|---|---|---|
| 1 | `sp_register_user(type, email, phone, hash, …)` | simple | users + subtype + address |
| 2 | `sp_change_password(user_id, new_hash)` | simple | users |
| 3 | `sp_set_availability(tech_id, start, end)` | simple | technician_slots |
| 4 | `sp_create_admin(...)` | simple | users + staff + audit |
| 5 | `sp_accept_bid(bid_id, customer_id)` | **complex** | bids (accept/reject), service_requests, technician_slots, payments, notifications, points |
| 6 | `sp_place_order(buyer_id, company_id, items jsonb, address)` | **complex** | orders, order_items, company_parts (stock), payments, points; rejects a line that is not in `company_id`'s inventory |
| 7 | `sp_complete_job(request_id, actor_id)` | **complex** | service_requests, request_events, payments (release), invoices, reviews eligibility, points, challenges |
| 8 | `sp_award_points(user_id, action, source_type, source_id)` | **complex (engine)** | points_ledger, badges, user_badges, user_challenges, notifications, tiers (awards badges the user now qualifies for and pays finished challenges; no per-action rule awards, D-075; writes a `badge_earned`, `challenge_completed` or `tier_changed` notification for each, D-106) |
| 9 | `sp_respond_booking(request_id, technician_id, accept)` | **complex** | service_requests (status), technician_slots (release or keep), notifications |

`sp_award_points` is replaced by `020_fix_award_points.sql` (D-093), which corrects its five-star streak loop and changes nothing else, and again by `021_notifications.sql` (D-106), which adds its award and tier notifications. `sp_award_points` also runs idempotency checks (one award per badge or challenge per user); `sp_accept_bid`, `sp_place_order`, `sp_complete_job` and `sp_respond_booking` call it internally. Posting a review is a single guarded INSERT (the five-subject XOR is enforced by a CHECK constraint), so it needs no procedure.

### 3.3 Report views (`019_views_reports.sql`) — 8 managerial + 3 detailed

The managerial views hold one aggregate row per UTC day (count, sum, min, max per group), so the API can apply the reports' `from`/`to` days and fold the days together; the detailed views are one row per line (D-092).

Managerial (cards/charts, min/max/avg/sum):
1. `v_rep_revenue` — revenue by month, min/max/avg transaction, count.
2. `v_rep_jobs` — jobs per status, avg completion hours.
3. `v_rep_ratings` — avg/min/max rating per technician + platform.
4. `v_rep_bids` — bids per request, avg proposed price, acceptance rate.
5. `v_rep_users` — counts per type, governorate, verification state.
6. `v_rep_escrow` — held/released/refunded sums, dispute count.
7. `v_rep_points` — points issued and spent, by source (badges, challenges, rewards), avg per user, top earners (D-075: no rule awards).
8. `v_rep_tiers` — users per tier, avg lifetime points.

Detailed (table + group by + sort):
9. `v_rep_order_lines` — order, company, part, qty, unit price, line total (group by company).
10. `v_rep_service_jobs` — request, customer, technician, service, category, governorate, status, amount.
11. `v_rep_points_ledger` — user, delta, source, date, running balance (no `rule` column: `points_ledger.rule_id` is always null, D-075).

All 11 are exposed by `GET /api/reports/managerial/:key` and `/detailed/:key` with date filters, rendered by `pages/staff/Reports.jsx` (DataTable + StatCard + recharts). `GET /api/reports` returns the managerial bodies and the detailed row counts in one call for the page's list (D-060). Response shapes: `docs/api/CONTRACT.md` "Reports".

### 3.4 Seed (requirement: ≥20 meaningful tuples in major tables)

- 2 governorates+districts, 5 categories, 10 services, 15 parts. (Counts corrected to the fake API's literals, which the reference seed loads verbatim — D-087.)
- 4 customers, 6 technicians (with skills + slots), 2 companies (one `both`, one `supplier_only`), 3 staff (1 admin, 2 support).
- 8 vehicles + 3 household assets, 20 service_requests across every status, 30 bids, 12 orders with 25 order_items, 20 payments, 25 reviews (all 5 subjects), 12 chat sessions with 40 messages, 5 tickets, 3 disputes, 18 badges, 0 point_rules, 4 tiers, 6 challenges, 8 rewards, ledger rows for each badge held (D-075). (Challenge and reward counts corrected to the fake API's literals — D-087.) The demo seed (`db/seed/demo.mjs`, D-097) loads the fake API's demo data and adds rows until each count here is met. The counts are minimums: the fake API already has 3 companies (also a `technician_only` one), 24 orders with 41 lines, 36 payments, 7 tickets and 4 disputes.

Password for all demo users: read from `DEMO_PASSWORD` in `.env` and hashed at seed time. No plaintext password is stored in the repository.

---

## 4. API surface

Auth: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PUT /me` (own details, customers, technicians and staff, D-047, D-073), `PUT /me/password`.

| Group | Endpoints |
|---|---|
| Customer | `GET /technicians` (skill, name, company, gov, rating, availability, D-123) · `GET /technicians/:id` · `GET/POST/PATCH/DELETE /me/assets` · `GET/POST/DELETE /me/family` (D-124) · `POST /requests` (with `slot_id` = direct booking, D-044; `company_id` = auto-assigned company booking, D-123; optional `asset_id`, D-124) · `GET /requests/mine` (technicians: their jobs, D-044) · `GET /requests/:id` (with its status events, D-044; staff read any request, D-064) · `PATCH /requests/:id` · `POST /bids/:id/accept` · `POST /requests/:id/pay` (optional `redemption_id`, D-075) · `POST /reviews` (technician, company or part, D-133) · `GET /orders/mine` · `PATCH /orders/:id/cancel` (buyer, while `placed`, D-132) · `GET /payments/mine` · `POST /disputes` (customers and technicians, D-131) |
| Technician | `GET/PUT /me/technician` (D-047) · `POST/DELETE /me/technician/company` (D-118) · `GET/POST/DELETE /technicians/me/slots` · `GET /requests/open` · `POST /requests/:id/bids` · `POST /requests/:id/accept|decline` · `PATCH /jobs/:id/status` · `POST /jobs/:id/invoice` · `GET /parts` (customers too, D-047) · `POST /orders` (payment held until delivery, D-047; optional `redemption_id`, D-075; customers too, D-078) · `GET /me/stats` |
| Company | `GET /companies` · `GET /companies/:id` (public directory & profile, D-123) · `GET /companies/employers` (D-118) · `GET/PUT /companies/me` · `GET/PUT /companies/me/inventory` · `POST /companies/me/parts` · `GET /companies/me/orders` · `PATCH /companies/me/orders/:id` (D-035) · `GET /companies/me/requests` (D-127) · `GET/POST /companies/me/technicians` · `DELETE /companies/me/technicians/:id` (D-117, D-127) · `GET /companies/me/reviews` · `GET /companies/me/sales` |
| Staff | `GET /staff/users` · `PATCH /staff/users/:id` · `POST /staff/admins` · `DELETE /staff/admins/:id` (D-116) · `GET /staff/payments` (D-066) · `PATCH /staff/payments/:id` (D-116) · `PUT /staff/payment-accounts` (oldest active admin only, D-122) · `GET /staff/disputes` · `PATCH /staff/disputes/:id` (optional `payment_action`, D-131) · `GET /staff/audit` · `CRUD /staff/rewards` (D-075) · `CRUD /staff/badges`, `/staff/challenges` (D-070; server notes: `docs/api/BACKEND_HANDOFF.md`, D-071) · `CRUD /staff/categories`, `/staff/services`, `/staff/parts`, `/staff/tiers`, `/staff/point-rules` (D-113) |
| Support | `GET /support/tickets` · `PATCH /support/tickets/:id` · `GET /support/requests` (D-064) · `GET /support/users/:id` (served to the one staff account with the Staff rows, D-059; shapes in `docs/api/CONTRACT.md` "Staff", D-063) |
| Common | `GET /services` (the catalog for the request form, D-044) · `GET /payments/accounts` (D-122) · `GET /tickets/mine` · `POST /tickets` (D-128) · `GET /chats` · `POST /chats` · `GET /chats/:id/messages` · `POST /chats/:id/messages` · `PATCH /chats/:id` (close or archive, Q-012) · `GET /me/points` · `GET /me/badges` (D-068) · `GET /rewards` · `POST /rewards/:id/redeem` (D-075) · `GET /leaderboard` · `GET /challenges` · `POST /challenges/:id/join` (D-069) · `GET /me/notifications` · `PATCH /me/notifications/:id` · `POST /me/notifications/read-all` (the header bell, every account type, D-106) · `GET /reports` (the reports page's list, D-060) · `GET /reports/managerial/:key` · `GET /reports/detailed/:key` |

---

## 5. Badges + Royal Points module (the differentiator)

Files: `db/migrations/014_gamification.sql`, `017/018` procs/triggers, `server/src/services/points.service.js`, `server/src/routes/gamification.routes.js`, `client/src/pages/profile/{Badges,PointsLedger,Stats}.jsx`, `client/src/pages/shared/{Leaderboard,Challenges,Rewards}.jsx`, `client/src/pages/staff/RuleBuilder.jsx`, `client/src/components/{PointsRing,BadgeCard,ProgressBar}.jsx`.

Logic:
1. **Badges give the points** (D-075) — each badge's `points_value` is credited once when it is earned, and a finished challenge pays its `reward_points`. `point_rules` stays in the schema with no rows, so no per-action award fires.
2. **Ledger** — every delta appended, spends on rewards included (`source_type` `redemptions`); balance = SUM(delta); expiry write-off rows keep the invariant.
3. **Idempotency** — one award per `(source_type, source_id, user)`: a badge once (`user_badges` PK), a challenge reward once.
4. **Badges** — metric+threshold rows, prerequisite chain, awarded once (`UNIQUE(user_id,badge_id)`), points snapshot stored on `user_badges`.
5. **Tiers** — Bronze/Silver/Gold/Royal from lifetime (never decreases); standing only, `privileges` left `{}`.
6. **Challenges** — join/enrol, progress increments on the same domain events, pay once.
7. **Anti-gaming** — no self-review/self-order points, completed/delivered states only, every award traceable.
8. **Surfaces** — profile ring + balance + badge shelf, progress bars, rewards to spend points on, leaderboard (month/role/governorate), Staff rule builder (rewards, badges, challenges) with preview.
9. **Rewards** (D-075) — points buy a reward (a fixed EGP discount on a service payment for customers, or on a parts order for technicians); the redemption is `pending` until used at checkout, then `fulfilled` with its `payment_id`; a refund returns it to `pending`. The payment keeps the full amount, the payee is paid in full and the buyer pays the amount less the discount. Companies buy **payout bonuses** instead (D-076): the oldest waiting one is added to the next payment released to them (a delivered order, or a job finished by one of their technicians).

---

## 6. Functionality traceability (all 51)

Legend: `R` = route, `P` = page, `S` = SQL object.

**Customer (10)**
1 register/login/profile → `POST /auth/register`, `PUT /me` · Login/Register/Settings (D-048) · `sp_register_user`
2 search technicians → `GET /technicians` · SearchTechnicians · `v_technician_search`
3 post request → `POST /requests` · NewRequest · `service_requests`+`request_events`
4 technician profiles/reviews → `GET /technicians/:id` · TechnicianProfile · `reviews`
5 book / accept bid → `POST /requests` with `slot_id` (D-044), `POST /bids/:id/accept` · TechnicianProfile, NewRequest, RequestDetail · `sp_accept_bid`
6 track status → `GET /requests/:id` (its `events`, D-044), `GET /requests/mine` · RequestDetail, Overview (D-048) · `request_events`
7 escrow payment → `POST /requests/:id/pay` (with a reward, D-075) · Checkout · `sp_accept_bid`/`payments`
8 review technician → `POST /reviews` · WriteReview · `reviews` XOR
9 history/invoices/tracking → `GET /payments/mine`, `GET /orders/mine` · MyPayments, MyOrders (shared, D-048)
(beyond the 10) order parts → `GET /parts`, `POST /orders` · Parts (shared with technicians, D-078) · `sp_place_order`
10 password/profile → `PUT /me/password`, `PUT /me` · Settings · `sp_change_password`

**Technician (12)**
1 register + verification → `POST /auth/register` · Register · `sp_register_user`
2 profile/certs/experience → `GET/PUT /me/technician` (D-047) · Profile
3 availability → `GET/POST/DELETE /technicians/me/slots` · Availability · `sp_set_availability`
4 browse + bid → `GET /requests/open`, `POST /requests/:id/bids` · OpenRequests · `bids`
5 accept/decline → `POST /requests/:id/accept|decline` · MyJobs · `sp_respond_booking`
6 manage jobs/progress → `GET /requests/mine`, `PATCH /jobs/:id/status` · MyJobs, JobDetail · `request_events`, `sp_complete_job`
7 supplier catalog → `GET /parts` · Parts · `company_parts`
8 place/track orders → `POST /orders` (one company per order; the cart places one per company, D-048), `GET /orders/mine` · Parts/MyOrders · `sp_place_order`
9 submit invoice → `POST /jobs/:id/invoice` · SubmitInvoice · `invoices`
10 reviews/badges → `GET /technicians/:id` (its `reviews`, D-048), `GET /me/badges` · Profile/Badges · `reviews`
11 password/profile → `PUT /me/password`, `PUT /me` · Settings · `sp_change_password`
12 stats/gamification → `GET /me/stats`, `GET /me/points` · Overview (D-048)/PointsLedger · `v_rep_points`

**Company / ex-Supplier (8 + 5)**
1 register + verification → `POST /auth/register` · Register
2 company profile → `GET/PUT /companies/me` · CompanyProfile
3 catalog post → `POST /companies/me/parts` · Inventory
4 prices/stock → `PUT /companies/me/inventory` · Inventory
5 inventory levels/reorder → `GET /companies/me/inventory` · Inventory
6 receive POs/fulfil → `GET /companies/me/orders`, `PATCH /companies/me/orders/:id` (placed → shipped → delivered, or cancelled; D-035) · CompanyOrders
7 sales reports → `GET /companies/me/sales` · SalesAnalytics
8 settings → `PUT /me/password` · Settings
C1 profile fields (reg/tax/website/type/owner)
C2 link technicians (company_type gate; includes accepting or declining sign-up requests, D-031) → `GET/POST /companies/me/technicians` · MyTechnicians
C3 monitor schedules/bids/jobs/inventory/orders → `GET /companies/me/orders`, `/inventory`, `/sales`, `/technicians` (no dashboard endpoint, Q-004) · company Overview
C4 reviews of technicians → `GET /companies/me/reviews` · CompanyReviews
C5 settings → `PUT /me/password` · Settings (details stay on CompanyProfile, D-073)

**Admin (8)**
1 login/manage account · Login, Settings → `PUT /me` (D-073)
2 create admins/permissions → `POST /staff/admins` · Admins · `sp_create_admin`
3 managerial reports → `GET /reports/managerial/:key` · Reports
4 detailed reports → `GET /reports/detailed/:key` · Reports
5 manage users → `PATCH /staff/users/:id` · Users
6 monitor transactions/disputes → `GET /staff/payments`, `/staff/disputes` · PaymentsMonitor, Disputes
7 password → `PUT /me/password` · Settings · `sp_change_password`
8 audit/analytics → `GET /staff/audit` (endpoint only; the AuditLog page was dropped, D-059) · platform analytics via `GET /reports/*` · `audit_logs`

**Support (8)**
1 login · Login
2 tickets/complaints → `/support/tickets` · Tickets
3 monitor requests/disputes → `/support/requests`, `/support/disputes`
4 assist accounts/payments → `/support/users/:id` · Users (read + note)
5 escalate → `PATCH /support/tickets/:id` (escalated)
6 read-only reports → `GET /reports/*` (role guard) · Reports
7 support/feedback reports → `v_rep_users`/tickets summary · Reports
8 password/account settings → `PUT /me/password`, `PUT /me` · Settings (D-073)

**All users:** chat (`chat_sessions`, `messages`) · badges (`user_badges`).

---

## 7. Build order (dependency waves)

1. **W0 scaffold** — root/client/server package.json, Vite+Tailwind, express skeleton, `db/pool.js`, `.env`.
2. **W1 schema** — migrations 001–016 in order (`001` enables `pg_trgm` and `btree_gist`); verify with `\d`.
3. **W2 procs + views** — 017/018/019; test each proc with a psql transaction and rollback.
4. **W3 seed** — reference + demo users + business data; verify ≥20 rows per major table.
5. **W4 auth + shell** — auth routes, JWT middleware, Layout, ProtectedRoute, Login/Register.
6. **W5 money path** — customer request → bids → accept → escrow → complete → review (the demo spine).
7. **W6 remaining roles** — technician slots/jobs, company inventory/orders, staff users/support.
8. **W7 reports + gamification UI** — 11 report tabs, badges/points/leaderboard/challenges, RuleBuilder.
9. **W8 harden** — tests, demo-reset, `ID.txt`, `WORKLOAD.md`, README, backup seed, dry-run demo.

The lane that owns each wave, its peer reviewer and the test script that proves it are fixed in §10.

---

## 8. Risks / open items

1. **User types**: the original design had 6 types (5 subtypes + Company), which exceeded the requirement's "2–4 types". The app and the schema report now use **4** (Company absorbs Supplier). Closed.
2. **Company functionality 2** says "link technicians *and suppliers*" — under the 4-type model a company cannot group suppliers; interpret as "link technicians; supply capability is `company_type=supplier_only|both`". State as an assumption.
3. **Schema report is outstanding** (user will supply at the end). Diff it against `db/migrations` and adjust naming before submission.
4. **Asset model**: app uses `assets`+`vehicles`+`household_assets` (household jobs); the old report only has Vehicle — keep the narrative consistent.
5. **Audit logs** are optional (TA edit 5) but Admin functionality 8 asks to view them → implement a read-only page over a light `audit_logs` table. **Dropped (D-059):** Hashem ruled the audit log out; the frontend has no audit page. Admin and support also share one staff area and one staff account in the frontend (D-059).
6. **Supplier entity** disappears; any seed/report text referencing "supplier account" becomes "company account with supplier capability".
7. **Company name** (D-030): `companies.company_name` is new; the schema report carries it (§3.1, §3.12 row 5, §6 note 22, §7.1 C06) and the migration that creates `companies` must add it. A technician's optional company at sign-up is a **request**: it is stored in `technicians.pending_company_id` and becomes `company_id` only when the company accepts it (C2) — D-031.
8. **API shapes are a frontend draft** (D-033): the client and its fake API (`client/src/mocks/`) follow `docs/api/CONTRACT.md`, which the frontend drafted before the server exists. Until the server owner marks a section **confirmed**, a server that answers differently changes that section first, then the client in the same pull request. The fake API is switched off with `VITE_API_MOCKS=off`.

---

## 9. Folder structure

This is the skeleton every pull request must respect. It fixes **where** code
goes, not which files exist yet; a file with no home in this tree means the tree
is wrong, not the file.

```text
TechSync/
├─ .github/                     PR template
├─ .githooks/                   pre-push guard
├─ docs/
│  ├─ requirements/             DB_Project.pdf (immutable)
│  ├─ schema/                   the schema and functionality report
│  │  ├─ diagrams/               ER overview, ER attributes, schema diagram as `.drawio` (edit in VS Code, D-109)
│  │  └─ build/                  `npm run schema:pdf` / `schema:diagrams`: the ER model, the generators, the ER overview layout, the print stylesheet (D-108–D-110)
│  ├─ api/                      endpoint contract consumed by the client
│  ├─ backend/                  how the server is built, and why
│  └─ design/                   UI art direction, palette record, image prompts
├─ db/
│  ├─ migrations/               numbered: schema → procedures → triggers → views
│  ├─ seed/                     reference data, then demo business data
│  ├─ scripts/                  create / migrate / seed / reset runners
│  ├─ tests/                    document invariants (`npm run check`) and SQL assertion suites
│  └─ backup/                   generated pg_dump for demos (gitignored)
├─ server/
│  ├─ src/
│  │  ├─ config/                environment loading
│  │  ├─ db/                    pool, transactions, procedure wrappers
│  │  ├─ middleware/            auth, role gates, validation, errors
│  │  ├─ utils/                 jwt, hashing, errors, pagination
│  │  ├─ validators/            one request schema per domain
│  │  ├─ routes/                one router per endpoint group (§4)
│  │  └─ services/              one service per domain; all SQL lives here
│  └─ test/                     API suites
├─ client/
│  ├─ public/                   served as-is
│  ├─ scripts/                  asset build scripts (role illustrations, D-041, D-043)
│  └─ src/
│     ├─ lib/                   api client, auth context, formatters
│     ├─ mocks/                 fake API (MSW) used until the server is wired in (D-033)
│     ├─ styles/                Tailwind entry and design tokens
│     ├─ assets/                images, icons, logos; roles/ holds the area illustrations (D-038, D-041)
│     ├─ components/
│     │  ├─ ui/                 buttons, inputs, cards, modals, tables
│     │  ├─ layout/             shell, sidebar, topbar, route guards
│     │  └─ domain/             job progress, request facts, parts, points, chat
│     ├─ pages/
│     │  ├─ auth/               login, register
│     │  ├─ customer/           customer functionalities 1–10
│     │  ├─ technician/         technician functionalities 1–12
│     │  ├─ company/            company functionalities 1–8 and C1–C5
│     │  ├─ staff/              admin, reports, rule builder, audit
│     │  ├─ support/            tickets, monitoring, user lookup
│     │  ├─ profile/            badges, points ledger, stats
│     │  └─ shared/             chat, leaderboard, challenges, rewards, 404
│     └─ test/                  component suites
└─ e2e/                         money-spine browser walk, page walk, fake-API parity (D-102)
```

Rules that follow from the tree:

1. **SQL lives in `services/`, never in `routes/`.** A router parses, authorises
   and answers; a service owns the queries and the transactions.
2. **One router per endpoint group in §4.** A new endpoint belongs to an
   existing group or adds a group to §4 — never an endpoint without a section.
3. **A page folder matches a role.** `pages/customer/` holds only what a
   customer sees; a screen two roles share lives in `pages/shared/`.
4. **`docs/api/CONTRACT.md` is a projection of §4**, not a second
   specification. When the two disagree, §4 wins and the contract is the bug.
5. **A migration is never edited once it has run on `main`.** A correction is
   the next number.
6. **Seed is not a migration.** `db/seed/` runs after `db/migrations/`;
   `db:reset` drops, migrates, then seeds, in that order.

### 9.1 Migration numbering

| Range | Contents |
|---|---|
| `001`–`016` | schema in dependency order: extensions → identity and accounts → companies → technicians → relationships → assets → catalog → inventory → scheduling → bids → orders → money → reviews and chat → gamification → operations |
| `017` | the 9 stored procedures (§3.2) |
| `018` | triggers `T1`–`T7` (report §7) |
| `019` | the 11 report views (§3.3) |
| `020`+ | corrections to earlier migrations, one number each (rule 5): `020` replaces `sp_award_points` (D-093); `021` replaces it again to write award and tier notifications (D-106) |
| `db/seed/` | reference data, then demo data (§3.4) |

Files are named `<number>_<subject>.sql` (`001_extensions.sql`,
`002_accounts.sql`, …). The table above fixes the order and the grouping, not the
number of files inside a group; a migration is never edited once it has run on
`main`, so a correction is always the next number.

## 10. Ownership, peer review and tests

### 10.1 Pairs

| Pair | Person | Lane | Peer — reviews the lane **and** writes its test script |
|---|---|---|---|
| Backend | Hashem (`hashemelhelo2827`) | database foundation and the money path | Youssef (`Youssef9151`) |
| Backend | Youssef (`Youssef9151`) | everything off the money path, plus the report views | Hashem |
| Frontend | Mostafa (`mostafaelshazly1`) | shell, Customer, Technician | Moaz (`Moaz-Amr-Mohammed`) |
| Frontend | Moaz (`Moaz-Amr-Mohammed`) | Company, Admin, Support, all analytics UI | Mostafa |

The peer carries **two** obligations: approving the pull request, and owning the
test script that proves the lane works. A lane without its peer test script is
not done. Nobody merges their own pull request, including the maintainer —
D-018 stays a one-off.

### 10.2 Lane contents

| Person | Database | Server | Client | Functionalities |
|---|---|---|---|---|
| Hashem | migrations `001`–`018`, reference seed, `db/scripts/` | auth, me (incl. `GET /me/stats`, D-083), customer, technician; requests, bids, jobs, payments, reviews, `GET /services` (D-083), all 9 procedures | — | Customer 1–10 · Technician 1–12 |
| Youssef | migration `019` (views), demo seed, `db/tests/` | chat, company, staff, support, gamification, reports, notifications | — | Company 1–8 + C1–C5 · Admin 1–8 · Support 1–8 · chat, gamification, reports |
| Mostafa | — | — | scaffold, `lib/`, `components/{ui,layout}`, `pages/{auth,customer,technician}`, chat and profile pages | Customer 1–10 · Technician 1–12 (UI) |
| Moaz | — | — | data-display components, `pages/{company,staff,support}`, `Reports`, gamification pages | Company · Admin · Support (UI) · 8 managerial + 3 detailed reports · badges, points, tiers, challenges |

Coverage check: 10 + 12 + 8 + 8 + 8 + 5 company extras = 51, plus the shared
chat and gamification surfaces. Every one of the 40 relations, 9 procedures and
11 views has exactly one backend owner.

### 10.3 Test scripts — one suite per person, written by the peer

| Suite | Path | Proves | Written by |
|---|---|---|---|
| Schema | `db/tests/` | 40 relations, §3.11 / §3.12 parity, `C01`–`C30`, `T1`–`T7`, ≥20 rows per major table | Youssef |
| Procedures | `db/tests/` | every `sp_*` runs inside a `BEGIN … ROLLBACK` block | Youssef |
| Views | `db/tests/` | the 11 report views return rows on seed data | Youssef |
| API (4a) | `server/test/routes.youssef.test.js` | Youssef's routes: company, staff, support, chat, gamification, reports, and their role guards | Hashem |
| API (4b) | `server/test/routes.hashem.test.js` | Hashem's routes: auth, me, customer, technician, requests, bids, jobs, payments, reviews, and their role guards | Youssef |
| Components | `client/test/` | Moaz's pages and components | Mostafa |
| Components | `client/test/` | Mostafa's shell, auth, customer and technician pages | Moaz |
| End-to-end | `e2e/` | request → bid → accept → escrow → complete → review | Mostafa |

Stack: `node --test` with `supertest` (server), `psql` assertion blocks
(database), Vitest with Testing Library and `jsdom` (client). No Jest, no ORM,
and no browser suite unless §8 gains one as a risk.

### 10.4 Wave owners

| Wave | Hashem | Youssef | Mostafa | Moaz |
|---|---|---|---|---|
| W0 | express skeleton, pool, `db` scripts | test harness and SQL runner | Vite + Tailwind, api client, auth context, routing | design tokens, `Table`, `StatCard`, `ChartCard`, `StatusBadge` |
| W1 | migrations `001`–`009`, then `010`–`016` | reviews both, drafts the schema suite | Login, Register | role shells |
| W2 | `017` procedures, `018` triggers | `019` views | search and request forms | `Reports` shell and its 11 configs |
| W3 | reference seed | demo seed | availability and jobs screens | inventory and orders screens |
| W4 | auth and me API, `docs/api/CONTRACT.md` | chat and notifications API | Login and Register wired, route guards | role dashboards wired |
| W5 | requests → bids → accept → pay → complete → review | review duty | customer 10 and technician screens live | reports live against `/reports/*` |
| W6 | review duty | company, staff, support APIs | invoices, stats, orders | company, admin and support live |
| W7 | review duty | gamification API | badges, points, leaderboard | `RuleBuilder`, `BadgesAdmin`, `Challenges` |
| W8 | `README.md`, `WORKLOAD.md`, `ID.txt` | seed backup, view checks | e2e spine, demo dry-run | chart smoke tests |

Every wave produces one pull request per person, each with the paired reviewer
assigned. Branch names follow `feat/…`, `fix/…`, `docs/…`, `chore/…`; module
examples: `feat/db-core-schema`, `feat/company-orders-api`,
`feat/customer-pages`, `feat/reports-ui`.

### 10.5 Review checklist

The peer checks, in this order:

1. Every table, column and status value is in report §3.11 / §3.12 — nothing
   invented, nothing renamed.
2. A change to a relation also changes §3, §3.11, §3.12 and `PLAN.md` §3.1, and
   the relation count is still **40**.
3. The endpoint is in §4, or §4 changed in the same pull request.
4. The peer's own suite goes red before the change and green after it.
5. No secret, no printed hash, no `DEMO_PASSWORD` in a log or a response.

---

*Plan v2 for the implementation phase. ER/report edits are frozen; this file is
the build plan, including where code lives (§9) and who builds it (§10).*
