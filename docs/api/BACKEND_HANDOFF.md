# Backend handoff: what the frontend needs the server to match

For the server team (Hashem, W4 owner, and Youssef). Written by Moaz's frontend lane, as of D-073, 2026-12-12.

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
| D-073 | `PUT /me` is **widened to staff** (names, phone, address; `staff.role`, `privilege` and `department_shift` stay read-only). Companies still get `403` there. The User shape adds `privilege` and `department_shift` for staff. | `account.js`, `db.js` |
| D-072 | Chats: the four §4 "Common" endpoints, unchanged, with their shapes. `POST /chats` takes the first message (`content`) and also `{ to_support: true }` instead of a `receiver_id`. | `chats.js` |
| D-075 | **Rewards.** Added: `GET /rewards`, `POST /rewards/:id/redeem`, `CRUD /staff/rewards`; `POST /requests/:id/pay` and `POST /orders` take an optional `redemption_id`; payments in `GET /payments/mine`, `GET /orders/mine`, `GET /requests/:id` and `GET /staff/payments` carry `discount`. **Removed:** `GET`/`PATCH /staff/point-rules` (no rules fire any more). Reports: `points` has `spent` and `by_source`; the ledger report drops `action` and its `rule` grouping. *Needs a schema migration* (§5). | `points.js`, `staffPoints.js`, `jobs.js`, `technician.js`, `account.js`, `staff.js`, `reports.js`, `mocks/rewards.js` |
| D-075 (Q-012) | Added: `PATCH /chats/:id` `{ status }`, either participant: open → closed or archived, closed → archived. | `chats.js` |
| D-076 | Company rewards: `rewards.applies_to` gains `payouts`; `GET /rewards` lists them to companies. `GET /companies/me/orders` adds `bonus`; `GET /staff/payments` adds `bonus`. No new endpoint. Also in D-076, frontend only: the sign-up page drops its "Staff accounts are created by an administrator" line (staff accounts still come only from `POST /staff/admins`) and its background no longer re-scatters. | `mocks/rewards.js` (`payBonus`, `bonusOf`), `company.js`, `jobs.js`, `staff.js`, `staffPoints.js` |
| D-078 | Customers order parts: the customer area gets the parts catalog, so `POST /orders` is called by customers as well as technicians (already allowed by T3 and report §5 item 24; the route guard must accept both). `orders` rewards are usable by customers too (`GET /rewards` lists them; `redemption_id` on their `POST /orders`). No new endpoint or column. | `technician.js` (`me(request, 'buyer')`), `mocks/rewards.js` (`USABLE_BY`) |

`/companies/me/dashboard` is dropped from PLAN.md §6 (Q-004 closed by D-075): the company Overview page is built from `GET /companies/me/orders`, `/inventory`, `/sales` and `/technicians`.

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

1. **No rule awards (D-075).** Points come only from badges (2) and challenges (3). `point_rules` stays in the schema
   with no rows; `points_ledger.rule_id` is always `NULL`. Domain events (a job completed, an order delivered, a review
   written) still call `sp_award_points`, but only so it can grant badges and update challenges.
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
4. **Tier** = the highest `tiers` row with `min_lifetime_points ≤ SUM(delta > 0)`. Lifetime points never go down, so
   spending points on a reward never costs a tier. `tiers.privileges` is `{}`: tiers are standing only.
5. **Reporting payouts to the client.** The pages announce new badges and challenge payouts. The fake API grants lazily
   on read and returns `earned_now` (badge ids) and `paid_now` (challenges). A server that grants inside
   `sp_award_points` has nothing left to grant on read. It can either:
   - return the grants made since the client last read (for example, the `user_badges.earned_date` and ledger rows
     newer than the last `GET /me/points`), or
   - return empty arrays, if notifications cover it instead.

   Say which in `CONTRACT.md` "Points and badges". **Answered (D-094):** the server runs `sp_award_points` on every
   points read and reports what that run granted; grants made by a domain event are not announced.
6. **Joining a challenge** is a single INSERT into `user_challenges`: `409` if the user has already joined, `422` once
   the challenge has ended.
7. **Rewards (D-075).** `POST /rewards/:id/redeem`, in one transaction: check the account type may use it
   (`services` → customers, `orders` → technicians and customers, `payouts` → companies), `stock > 0` (`409`) and the balance (`422`); insert the
   `redemptions` row (`pending`, `payment_id NULL`); write a ledger row `delta = -point_cost, rule_id NULL,
   source_type 'redemptions', source_id redemption_id`; `stock - 1`.
8. **Using a reward.** `sp_accept_bid`'s pay step and `sp_place_order` take an optional `redemption_id`: it must be the
   payer's, `pending`, and of the right `applies_to` (`422` with `fields.redemption_id`). Insert the payment with the
   **full** `amount` (T2 unchanged), then set the redemption `fulfilled` with `payment_id`. The buyer is charged
   `amount - min(discount_egp, amount)`; the payee is paid `amount` on release. A refund (cancelled request or order) sets
   the redemption back to `pending` and `payment_id NULL`; the points are not returned, the reward is.
   **Company payout bonuses (D-076):** whenever a payment is **released** (`sp_complete_job`, or an order marked
   `delivered`), find the company it pays: `payee_company_id`, or for a job the technician's `technicians.company_id`.
   If that company has a `pending` redemption of a `payouts` reward, take the oldest, set it `fulfilled` with this
   `payment_id`, and pay the company `discount_egp` on top. A payment can carry both the buyer's discount and the
   company's bonus, so the unique key is `(payment_id, user_id)`, not `payment_id`.
9. The points report groups the ledger by `source_type` (`by_source`): badges, challenges, and rewards spent.

### 3.3 Staff rule builder (D-070, D-075)
- **Rewards:** full CRUD. Once anyone has bought a reward, `discount_egp` and `applies_to` are locked (`422`) and it
  can't be deleted (`409`; set `stock` to 0 to stop selling it). `GET` adds `redeemed` and `waiting` counts. There are
  no point-rule endpoints any more.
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

### 3.5 Chats (D-072)
- **No empty sessions.** `POST /chats` inserts the `chat_sessions` row and its first `messages` row in one transaction.
- **One open session per pair.** If the two people already share an `open` session, whichever of them started it, the
  new message goes into it (`200`) rather than a second session (`201`).
- **Support.** `{ to_support: true }` picks a staff account: `role = 'support'` if one is active, else any active staff.
- **Read receipts.** `GET /chats/:id/messages` sets `is_read = true` on the other side's messages.
- **Rules.** Only `open` sessions take messages (`422`). A session the caller is not in answers `404`, not `403`.
  `message_id` comes from T6 and `sender_role` from the caller's side of the session, so T5 holds.
- **Closing (Q-012, D-075).** `PATCH /chats/:id` lets either participant move `open` → `closed`/`archived` or
  `closed` → `archived`; nothing reopens a session.
- `messages` has no `sent_at`: `created_at` is the send time (Q-013; PLAN.md §3.1 fixed).

## 4. Sample values, now confirmed

Q-008–Q-011 are closed by D-075: these values are written into report §3.12.2 and are the ones to seed.

| Question | What the fake API uses | Where it shows |
|---|---|---|
| Q-008 | Tier thresholds 0 / 300 / 800 / 1,500 (D-075; lower, since only badges give points). `privileges` `{}`. `point_rules` has no rows. `source_type` ∈ `user_badges`, `user_challenges`, `redemptions`. Rewards: eight in `mocks/rewards.js` (three service discounts, three parts discounts, two company payout bonuses). | Points page, Reports |
| Q-009 | `staff_manages_user.action` ∈ `verified`, `unverified`, `deactivated`, `reactivated` | Users page history |
| Q-010 | `badges.category` = account type. `tier_label` ∈ Bronze/Silver/Gold/Royal. Metrics: `first_completion`, `jobs_completed`, `reviews_written`, `assets_serviced`, `jobs_paid`, `lifetime_points`, `verified`, `on_time_percent`, `service_categories`, `five_star_streak`, `active_listings`, `orders_fulfilled`. Three have no data behind them (`dispatch_24h_percent`, `partner_rating`, and `on_time_percent`, which needs per-job lateness), so staff grant those badges. Badges carry no perks of their own: the benefits are rewards bought with their points. | Points page, rule builder |
| Q-011 | `challenges.metric` ∈ `jobs_completed` (technicians), `reviews_written` (everyone), `orders_delivered` (buyers), `orders_fulfilled` (companies). The audience is derived from the metric, because `challenges` has no audience column. | Challenges page, rule builder |

The concrete badge rows (18, from `Reference/Badges Concepts.jpeg`) are in `mocks/badges.js`. The challenge rows are
in `mocks/challenges.js`.

## 5. Schema items

| Item | Status |
|---|---|
| `technicians.pending_company_id` (nullable FK → companies, ON DELETE SET NULL), D-031 | Applied to the report. The migration is still to do. |
| `rewards.discount_egp numeric(12,2) NOT NULL`, `rewards.applies_to text NOT NULL` (`services`/`orders`/`payouts`), `redemptions.payment_id bigint NULL → payments` (RESTRICT) with UNIQUE (`payment_id`, `user_id`), C31–C32, D-075, D-076 | Applied to the report (§3.12 rows 35–36, §7). The migration is still to do. Relation count unchanged (40). |
| Per-badge perks column | Not needed (D-075). |
| Challenge audience column | Not needed: the audience follows the metric (D-075). |

## 6. Suggested order for wiring the server in

1. Auth (`/auth/*`, `/me`, `/me/password`). To point the client at the server, set `VITE_API_MOCKS=off` and
   `VITE_API_URL` in `client/.env.local` (`client/src/lib/env.js`).
2. Job loop (`/services`, `/technicians*`, `/requests*`, `/bids*`, `/jobs*`, `/reviews`), with `sp_accept_bid`,
   `sp_respond_booking` and `sp_complete_job`.
3. Parts and orders (`/parts`, `/orders`, `/companies/me/*`), with `sp_place_order`.
4. Points (`sp_award_points` as in §3.2, then `/me/points`, `/me/badges`, `/leaderboard`, `/challenges*`, `/rewards*`).
5. Staff and support (`/staff/*`, `/support/*`), the rule builder and reports.
6. Chats (`/chats*`, §3.5).

Each step has client tests that run against the fake API (`client/src/test/*.test.jsx`, `npx vitest run`). Running the
same pages against the server with the seed loaded is the end-to-end check.
