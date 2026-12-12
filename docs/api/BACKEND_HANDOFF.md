# Backend handoff: what the frontend needs the server to match

For the server team (Hashem, W4 owner, and Youssef). Written by Moaz's frontend lane, as of D-071, 2026-12-12.

The whole frontend runs today on a fake API (`client/src/mocks/`, D-033). Each request shape the client sends and each
response it reads is written in [`CONTRACT.md`](CONTRACT.md), marked **draft**. This file covers three things for the
server: what changed from `PLAN.md` §4, which rules live on the server, and which values still need your sign-off.
It doesn't define any shapes itself: when it disagrees with `CONTRACT.md`, `CONTRACT.md` wins, and both answer to
`PLAN.md` §4 and the schema report.

**How to use it.** Work through §6 in order. For each endpoint:
1. Build it to the `CONTRACT.md` section.
2. Check the result against the fake handler named in §2. That handler is a working reference: it has the same
   validation, the same status codes and the same error messages.
3. Mark the `CONTRACT.md` section **confirmed**, or change it there first, so the client can follow in the same pull
   request (D-033).

---

## 1. Ground rules the client depends on

| Topic | What the client expects |
|---|---|
| Errors | `{ "error": { "message", "fields"? } }`. The client shows `message` to the user exactly as written, so write it as a sentence a user can act on. `fields` maps a **request body field name** to its message, and forms show each one under its own input. |
| Status codes | `401` signed out · `403` not allowed · `404` not found · `409` a UNIQUE value is taken, or a delete is blocked by rows that point at the target · `422` a broken rule · `201` created · `204` no body. |
| Auth | `Authorization: Bearer <jwt>`. `GET /auth/me` returns the user that `areaOf()` routes on (`user_type`; any staff account lands on `/staff`, D-059). |
| Names | Every field is a column name from report §3.12, and every value comes from §3.12.2. Where the report gives no values, the client uses the sample values in §4 below. |
| Secrets | `hashed_password` never appears in a response. |

## 2. Changes to `PLAN.md` §4 (all already applied to §4 and `CONTRACT.md`)

| Decision | Change | Fake handler |
|---|---|---|
| D-031 | `POST /auth/register` records a technician's chosen company in a **new nullable `technicians.pending_company_id`**. The company accepts the technician through `POST /companies/me/technicians`. *Needs a schema migration.* | `mocks/handlers/auth.js`, `company.js` |
| D-034 | Company sign-up: `users.first_name`/`last_name` hold the account holder, and `owner_*` hold the legal owner (copied over when "I own this company" is ticked). | `auth.js` |
| D-035 | `PATCH /companies/me/order-items/:id` → **`PATCH /companies/me/orders/:id`** `{ status }`. The allowed moves are placed→shipped, placed→cancelled and shipped→delivered. | `company.js` |
| D-044 | Job loop. A direct booking is `POST /requests` with a `slot_id` (no `/slots/:id/book`). The events come inside `GET /requests/:id`. Added: `GET /services`. `GET /requests/mine` depends on the caller's role. | `jobs.js` |
| D-047 | Added: `PUT /me`, `PUT /me/password`, `GET/PUT /me/technician`, `GET /me/stats`, `GET /parts`, plus the slot rules and `POST /orders` rules. | `account.js`, `technician.js`, `jobs.js` |
| D-060 | Added: `GET /reports`, which returns the list of all 11 reports in one call. Detailed reports take `?group_by=` and `from`. | `reports.js` |
| D-063 | `/support/disputes` is served by `/staff/disputes`, since one staff account does both jobs (D-059). | `staff.js` |
| D-064 | Added: `GET /support/requests`. Staff can read any `GET /requests/:id`. | `staff.js`, `jobs.js` |
| D-066 | `GET /staff/payments` shape. | `staff.js` |
| D-068 | `GET /me/points`, `GET /me/badges` shapes, plus `earned_now`. | `points.js` |
| D-069 | `GET /leaderboard`, `GET /challenges`, `POST /challenges/:id/join`, plus `paid_now`. | `points.js` |
| D-070 | `CRUD /staff/point-rules` is **narrowed to `GET` + `PATCH /:id`**. `CRUD /staff/badges` and `/staff/challenges` are full CRUD, with lock rules. | `staffPoints.js` |

Still not in §4 and still open: `/companies/me/dashboard` (Q-004). The company overview page doesn't use it today.

## 3. Server rules the frontend relies on

### 3.1 Job loop and money (D-044, D-047)
- A payment row is created **at checkout** (`POST /requests/:id/pay`, status `held`), not when a bid is accepted.
  `cash` is refused for escrow.
- A job can start only once it is paid, and can complete only once it is invoiced. `sp_complete_job` releases the payment
  and marks the invoice `paid`.
- Cancelling a request while it is `open` or `assigned` rejects the pending bids, refunds a held payment and frees the slot.
- When an order is `delivered`, its payment is released. When it is `cancelled`, the payment is refunded and the stock
  goes back.
- A technician accepts a direct booking **with a price**. That price is stored as the request's `accepted` bid
  (`bid_type` `fixed`).

### 3.2 Points engine: everything goes through `sp_award_points` (PLAN.md §3.2 row 8)
The fake API spreads this logic over `mocks/badges.js`, `mocks/challenges.js` and `handlers/points.js`. On the server
it belongs in **`sp_award_points`**. There are no `sp_award_badge` or `sp_join_challenge` procedures: the Q-010 and
Q-011 rows wrongly named them, and D-071 corrects this.

1. **Rule awards.** Rows look like `points_ledger(delta = ±base_points, rule_id, source_type = <source table>, source_id)`.
   A penalty rule writes a negative `delta`. The daily cap and idempotency checks work as in PLAN.md §5 item 3.
2. **Badges.** After every award, grant each badge of the user's `category` (= `users.user_type`) whose metric has
   reached its `threshold`. Each badge is granted once. A grant writes:
   - `user_badges(points_awarded = badges.points_value)`, and
   - a ledger row `delta = points_value, rule_id NULL, source_type 'user_badges', source_id badge_id`.

   Repeat until nothing new is granted, because a badge's points can push lifetime points past a `lifetime_points`
   badge's threshold.
3. **Challenges.** Progress counts the metric's events from `max(joined_at, starts_at)` to `ends_at`. Reaching
   `target_value` sets `completed_at` and writes a ledger row `delta = reward_points, rule_id NULL,
   source_type 'user_challenges', source_id challenge_id`. This happens once. Update challenges **before** badges, since a
   reward can cross a badge threshold.
4. **Tier** = the highest `tiers` row with `min_lifetime_points ≤ SUM(delta > 0)`. Lifetime points never go down, so a
   penalty never costs a tier.
5. **Reporting payouts to the client.** The pages announce new badges and challenge payouts. The fake API grants lazily
   on read and returns `earned_now` (badge ids) and `paid_now` (challenges). A server that grants inside
   `sp_award_points` has nothing left to grant on read. It can either:
   - return the grants made since the client last read (for example, the `user_badges.earned_date` and ledger rows
     newer than the last `GET /me/points`), or
   - return empty arrays, if notifications cover it instead.

   Say which in `CONTRACT.md` "Points and badges".
6. **Joining a challenge** is a single INSERT into `user_challenges`: `409` if the user has already joined, `422` once
   the challenge has ended.
7. The reports read rule-less ledger rows (badges and challenges) as their own group (`by_rule` has an entry with
   `action: null`).

### 3.3 Staff rule builder (D-070)
- **Point rules:** only `base_points`, `daily_cap` and `applies_to_role` can change. `action` and `is_penalty` are
  fixed, and there is no create or delete. `GET` includes the last 30 days' `usage`, which the preview uses.
- **Badges:** once anyone holds a badge, its `category`, `metric` and `threshold` are locked (`422`) and it can't be
  deleted (`409`). `icon_url` is unique (`409`/`422` with `fields.icon_url`). Holders keep their
  `user_badges.points_awarded`. A new badge reaches accounts that already qualify the next time
  `sp_award_points` runs for them. *Suggestion:* run it once for all accounts when a badge is created.
- **Challenges:** once anyone has joined, `metric`, `target_value` and `starts_at` are locked (`422`) and the challenge
  can't be deleted (`409`). The client sends days (`YYYY-MM-DD`): `starts_at` is the first moment of the first day, and
  `ends_at` is `T23:59:59.999Z` of the last day.
- No change rewrites existing ledger rows (PLAN.md §5 item 2).

### 3.4 Staff desk (D-059, D-063, D-064, D-066)
- **One staff area.** Every staff endpoint accepts any staff user, whatever their `staff.role`. There is no audit-log
  page (Admin functionality 8 was dropped), but `audit_logs` and `staff.role` stay in the schema.
- `PATCH /staff/users/:id` writes one `staff_manages_user` row per change (see Q-009 for the `action` values). Staff
  can't disable their own account (`422`).
- `PATCH /staff/disputes/:id` and `PATCH /support/tickets/:id`: the allowed status moves are listed in `CONTRACT.md`.

## 4. Sample values waiting for confirmation

The client works with these values today. Confirm them or replace them; if you replace one, tell Moaz so the seed and
the labels can follow.

| Question | What the fake API uses | Where it shows |
|---|---|---|
| Q-008 | Tier thresholds 0 / 500 / 1,000 / 2,000 (D-068). `privileges`: `parts_discount_percent` 2/5/10, `priority_support`, `featured_profile`. `applies_to_role` takes `users.user_type` values. `source_type` holds the source table's name. | Points page, Reports |
| Q-009 | `staff_manages_user.action` ∈ `verified`, `unverified`, `deactivated`, `reactivated` | Users page history |
| Q-010 | `badges.category` = account type. `tier_label` ∈ Bronze/Silver/Gold/Royal. Metrics: `first_completion`, `jobs_completed`, `reviews_written`, `assets_serviced`, `jobs_paid`, `lifetime_points`, `verified`, `on_time_percent`, `service_categories`, `five_star_streak`, `active_listings`, `orders_fulfilled`. Two have no data behind them (`dispatch_24h_percent`, `partner_rating`), so staff grant those badges. Also open: should badges carry their own perks (a new column)? | Points page, rule builder |
| Q-011 | `challenges.metric` ∈ `jobs_completed` (technicians), `reviews_written` (everyone), `orders_delivered` (buyers), `orders_fulfilled` (companies). The audience is derived from the metric, because `challenges` has no audience column. | Challenges page, rule builder |

The concrete badge rows (18, from `Reference/Badges Concepts.jpeg`) are in `mocks/badges.js`. The challenge rows are
in `mocks/challenges.js`.

## 5. Schema items

| Item | Status |
|---|---|
| `technicians.pending_company_id` (nullable FK → companies, ON DELETE SET NULL), D-031 | Applied to the report. The migration is still to do. |
| Per-badge perks column | Only if Q-010 says yes. |
| Challenge audience column | Only if Q-011 says yes. |

## 6. Suggested order for wiring the server in

1. Auth (`/auth/*`, `/me`, `/me/password`). To point the client at the server, set `VITE_API_MOCKS=off` and
   `VITE_API_URL` in `client/.env.local` (`client/src/lib/env.js`).
2. Job loop (`/services`, `/technicians*`, `/requests*`, `/bids*`, `/jobs*`, `/reviews`), with `sp_accept_bid`,
   `sp_respond_booking` and `sp_complete_job`.
3. Parts and orders (`/parts`, `/orders`, `/companies/me/*`), with `sp_place_order`.
4. Points (`sp_award_points` as in §3.2, then `/me/points`, `/me/badges`, `/leaderboard`, `/challenges*`).
5. Staff and support (`/staff/*`, `/support/*`), the rule builder and reports.

Each step has client tests that run against the fake API (`client/src/test/*.test.jsx`, `npx vitest run`). Running the
same pages against the server with the seed loaded is the end-to-end check.
