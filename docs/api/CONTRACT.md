# API contract

The request and response shape of every `PLAN.md` §4 endpoint, for the client (DECISIONS D-024).
This file is a **projection of §4**: it never adds an endpoint, and when the two disagree §4 wins.
Field names are the column names of report §3.12; allowed values are report §3.12.2.

> **Status: draft from the frontend (DECISIONS D-033), confirmed section by section
> as the server lands.** The client and its fake API (`client/src/mocks/`) use these
> shapes today. The server owner (Hashem, W4) confirms each section or changes it
> here first; the client then follows in the same pull request.
> A section marked **Confirmed** is binding for both sides: the server answers
> exactly as written there (Auth/Account since D-081; Job loop and the Account
> history endpoints since D-088; Company since D-091; Reports since D-092; Points and badges since D-094; Chats since D-095; Staff and Staff: points rules since D-096).

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON in and out (`Content-Type: application/json`). |
| Auth | `Authorization: Bearer <token>`, the JWT from `/auth/login` or `/auth/register` (`PLAN.md` W11). |
| Success | `200` with a body, `201` when something was created, `204` with no body. |
| Errors | `{ "error": { "message": string, "fields"?: { [field]: string } } }`. `message` is shown to the user as written. `fields` names the request field at fault, so the form can show the message under it. |
| Status codes | `401` not signed in or bad credentials · `403` signed in but not allowed (or account disabled) · `404` not found · `409` a UNIQUE value is taken · `422` the request breaks a rule. |
| Secrets | No response ever contains `hashed_password` (`AGENTS.md` review item 5). |

## Shared shapes

### User

What the server returns for the signed-in user. The `users` columns (§3.12 row 1) minus `hashed_password`,
plus the fields of the account type that the client needs to route and label the user:

| Field | When | Source |
|---|---|---|
| `user_id`, `user_type`, `email`, `phone_number`, `first_name`, `last_name`, `address_governorate`, `address_district`, `address_city`, `address_street`, `bio`, `is_verified`, `is_active`, `created_at`, `updated_at` | always | `users` |
| `role`, `privilege`, `department_shift` | `user_type = staff` | `staff` (D-073) |
| `company_name`, `company_type` | `user_type = company` | `companies` |
| `company_id`, `pending_company_id` | `user_type = technician` | `technicians` (D-031) |

## Auth

### `POST /auth/register`

Creates a customer, technician or company account (`sp_register_user`, `PLAN.md` §6). Staff
accounts are never created here (`POST /staff/admins`).

Request:

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_type` | `customer` \| `technician` \| `company` | yes | |
| `first_name`, `last_name`, `email`, `phone_number` | string | yes | the person signing up |
| `password` | string | yes | at least 8 characters; hashed with bcrypt, never stored |
| `years_of_experience` | integer ≥ 0 | technician | `0` when left empty |
| `skills`, `qualifications` | string[] | technician | one row each in `technician_skills` / `technician_qualifications`; may be empty |
| `pending_company_name` | string \| null | technician | must match `companies.company_name` (case-insensitive) of a company whose `company_type` is `technician_only` or `both`; stored as `technicians.pending_company_id` (D-031) |
| `company_name`, `company_type`, `registration_number`, `tax_number` | string | company | |
| `owner_first_name`, `owner_last_name` | string | company | the sign-up form copies the person's own name when they own the company (D-034) |
| `website`, `business_category` | string \| null | company | |

Responses:

- `201` `{ "token": string, "user": User }`: the new account is signed in.
- `409` with `fields` for each taken UNIQUE value: `email`, `phone_number`, `company_name`, `registration_number`, `tax_number`, `website`.
- `422` with `fields.pending_company_name` when that company doesn't exist or doesn't employ technicians; with `fields` per missing required field.

### `POST /auth/login`

Request `{ "email": string, "password": string }`.

- `200` `{ "token": string, "user": User }`
- `401` when the email and password don't match an account (the message doesn't say which one was wrong).
- `403` when `users.is_active` is false.

### `GET /auth/me`

- `200` `{ "user": User }`
- `401` when the token is missing, expired or belongs to a disabled account. The client then forgets the token.

### `POST /auth/logout`

- `204`. The client forgets its token either way.

### `PUT /me/password`

See "Account" below (D-047).

## Company

**Confirmed** (D-091): the server answers every endpoint below exactly as written, with the fake API's
messages (`client/src/mocks/handlers/company.js`).

Every endpoint here needs a signed-in **company** account (`403` otherwise). Inventory, orders and sales
also need `company_type` `supplier_only` or `both`; technicians need `technician_only` or `both`
(report §2.7 functionality 2, `PLAN.md` §8 item 2). A company of the wrong type gets `403`.

### `GET /companies/me` · `PUT /companies/me`

Company functionalities 2 and C1. `GET` returns `{ "company": CompanyProfile }`, where CompanyProfile is
the `users` row (minus `hashed_password`) merged with the `companies` row (§3.12 rows 1 and 5).

`PUT` takes any of: `company_name`, `company_type`, `registration_number`, `tax_number`, `website`,
`business_category`, `owner_first_name`, `owner_last_name` (companies) and `first_name`, `last_name`,
`phone_number`, `address_governorate`, `address_district`, `address_city`, `address_street`, `bio` (users).
Empty optional text is stored as `null`. Returns `{ "company": CompanyProfile }`.
`422` with `fields` for a missing required value or a taken UNIQUE value (`company_name`,
`registration_number`, `tax_number`, `website`, `phone_number`). `email` and the password are not
changed here.

### `GET /companies/me/inventory`

Company functionality 5. `{ "items": InventoryItem[] }`, one per `company_parts` row of this company:

| Field | Source |
|---|---|
| `part_id`, `name`, `colour`, `weight_grams`, `brand`, `model_number` | `parts` |
| `unit_price`, `stock_qty`, `reorder_level`, `is_listed` | `company_parts` |

A part is **low** when `stock_qty <= reorder_level` (Supplier functionality 5); the client works this out.

### `PUT /companies/me/inventory`

Company functionality 4, one part at a time. Body: `part_id` plus any of `unit_price` (> 0, two decimals),
`stock_qty` (integer ≥ 0), `reorder_level` (integer ≥ 0), `is_listed` (boolean).
Returns `{ "item": InventoryItem }`. `404` if the part is not in this company's inventory; `422` with
`fields` for a bad value.

### `POST /companies/me/parts`

Company functionality 3. Body: `name` (required), `brand`, `model_number`, `colour`, `weight_grams`
(integer > 0) — the `parts` columns — plus `unit_price`, `stock_qty`, `reorder_level`, `is_listed` for the
company's own `company_parts` row. Parts are shared between companies (report §5 item 13): when a part
with the same `brand` and `model_number` exists (case-insensitive), it is reused and only the
`company_parts` row is added. Returns `201 { "item": InventoryItem }`. `409` with
`fields.model_number` when this company already lists that part; `422` with `fields` for bad values.

### `GET /companies/me/orders`

Company functionality 6. `{ "orders": Order[] }`, newest first. Order is the `orders` row (§3.12 row 21)
plus:

- `placed_by`: `{ user_id, user_type, first_name, last_name }` of `placed_by_user_id`
- `items`: `[{ part_id, name, qty, unit_price_at_order }]` from `order_items` and `parts`
- `bonus`: the payout bonus TechSync added to the order's payment (D-076), `0` if none

### `PATCH /companies/me/orders/:id`

Company functionality 6, fulfilment (D-035). Body `{ "status": "shipped" | "delivered" | "cancelled" }`.
Allowed moves: `placed → shipped`, `placed → cancelled`, `shipped → delivered`. Returns
`{ "order": Order }`. `404` if the order is not this company's; `422` for any other move.
Settles the order's payment (D-047): `delivered` makes it `released` (and uses the company's oldest `pending`
payout bonus on it, D-076); `cancelled` makes it `refunded` and
puts each line's `qty` back into `company_parts.stock_qty`.

### `GET /companies/me/technicians` · `POST /companies/me/technicians`

Company functionality C2 (D-031). `GET` returns `{ "members": Technician[], "requests": Technician[] }`:
technicians whose `company_id`, respectively `pending_company_id`, is this company. Technician:
`user_id`, `first_name`, `last_name`, `email`, `phone_number`, `address_governorate`, `is_verified`,
`created_at` (users), `years_of_experience`, `rating_cache` (technicians), `skills` (string[] from
`technician_skills`).

`POST` body `{ "technician_id": number, "decision": "accept" | "decline" }` answers a request: accept sets
`company_id` and clears `pending_company_id`; decline only clears it. Returns
`{ "technician": Technician, "decision": string }`. `404` if that technician has no request waiting
for this company.

### `GET /companies/me/reviews`

Company functionality C4. `{ "reviews": Review[] }`, newest first: reviews whose subject is this company,
a technician whose `company_id` is this company, or a part in its inventory. Review: `review_id`,
`rating`, `comment`, `review_date`, `order_id` (reviews row 25), `reviewer` (`{ user_id, user_type,
first_name, last_name }`), `subject` (`{ type: "company" | "technician" | "part", id, name }`).

### `GET /companies/me/sales`

Company functionality 7. Counts orders whose status is `shipped` or `delivered`, over the last six
calendar months including the current one:

- `months`: `[{ month: "YYYY-MM", revenue, orders }]`, oldest first, every month present (zero when empty)
- `top_parts`: up to five `[{ part_id, name, qty, revenue }]`, highest revenue first

The company overview (functionality C3) is built from these endpoints; `/companies/me/dashboard` is not in
`PLAN.md` §4 (Q-004).

## Job loop

Customer functionalities 2–8 and Technician functionalities 4–6 and 9 (report §2.2, §2.3; DECISIONS D-044).
Tables: `service_requests`, `request_events`, `bids`, `technician_slots`, `payments`, `invoices`, `reviews`,
`services`, `categories` (§3.12 rows 13, 14, 17–20, 23–25). Statuses are §3.12.2.

The loop: a customer **posts** a request (`request_type = posted`) and technicians bid, or **books** a
technician's free slot (`request_type = direct`) and the technician accepts with a price. Either way the
request becomes `assigned` with exactly one `accepted` bid (§7.1 C13), and its price is that bid's
`proposed_price`. The customer pays it into escrow (`payments.status = held`, §7.2 T2). The technician
starts (`in_progress`), submits the invoice, and completes the job, which releases the payment and marks
the invoice `paid` (`sp_complete_job`). The customer then reviews the technician. Every status change adds
a `request_events` row with its actor.

### Shared shapes

**Confirmed** (D-088): the server returns exactly these shapes for the endpoints
confirmed below.

**Person**: `{ user_id, user_type, first_name, last_name }` from `users`.

**TechnicianCard**: `user_id`, `first_name`, `last_name`, `address_governorate`, `bio`, `is_verified` (users),
`years_of_experience`, `rating_cache` (technicians), `skills` (string[]), `company` (`{ user_id, company_name }`
or `null` when freelance), `finished_jobs` (completed requests on which this technician holds the accepted bid
or the booked slot), `next_free_slot` (the earliest free slot's `start_time`, or `null`).

A slot is **free** when it is not `is_blocked`, starts in the future, and no request holds it
(`service_requests.slot_id`, D-007).

**RequestSummary**: the `service_requests` row plus

| Field | Meaning |
|---|---|
| `service` | `{ service_id, name, category, base_price }` from `services` and `categories` |
| `customer`, `technician` | Person. `technician` is the accepted bid's technician, else the booked slot's, else `null` |
| `accepted_price` | the accepted bid's `proposed_price`, or `null` |
| `bid_count` | bids not `rejected` |
| `payment_status` | the request's payment `status` (a `refunded` payment counts as none), or `null` |
| `has_invoice`, `reviewed` | whether an invoice exists; whether the customer reviewed this job |
| `slot` | `{ slot_id, start_time, end_time }` for a direct booking, else `null` |

`location_street` is `null` for a technician who is not on the job yet; they see district and governorate only.

**RequestDetail**: RequestSummary plus

- `events`: `[{ event_id, status, happened_at, actor: Person }]`, oldest first (Customer functionality 6)
- `bids`: `[{ bid_id, request_id, technician_id, estimated_minutes, status, bid_type, proposed_price, technician }]`,
  where `technician` is Person plus `is_verified`, `rating_cache`, `years_of_experience`. The customer sees
  every bid; a technician sees only their own.
- `payment`: `{ payment_id, amount, method, status, created_at }` or `null`
- `invoice`: the `invoices` row or `null`
- `review`: `{ review_id, rating, comment, review_date }` the customer wrote for this job, or `null`

### `GET /services`

**Confirmed** (D-088).

Any signed-in user. `{ categories: [{ category_id, name, default_duration_minutes }], services: [{ service_id,
category_id, name, base_price, estimated_duration_minutes }] }`. The request form needs `service_id`
(§3.12 row 18, NOT NULL); added to `PLAN.md` §4 by D-044.

### `GET /technicians`

**Confirmed** (D-088).

Customer functionality 2. Query, all optional: `skill` (part of a skill, case-insensitive; the server uses the
trigram index, D-011), `governorate` (exact `users.address_governorate`), `min_rating` (number;
`rating_cache >=`), `available=true` (a free slot in the next 7 days). Only active technicians
(`users.is_active` and `technicians.is_active`). Returns `{ technicians: TechnicianCard[] }`, highest
`rating_cache` first (unrated last), then most `finished_jobs`.

### `GET /technicians/:id`

**Confirmed** (D-088).

Customer functionalities 4 and 5. `{ technician: TechnicianCard & { qualifications: string[] }, reviews:
[{ review_id, rating, comment, review_date, service_request_id, reviewer: Person }], slots: [{ slot_id,
start_time, end_time }] }`. `reviews` are those whose subject is this technician, newest first; `slots` are
the free ones, soonest first (`[]` while the technician is paused, D-130). `404` for an unknown id.

### `POST /requests`

**Confirmed** (D-088).

Customer functionality 3, and 5 when `slot_id` is given. Customer accounts only (`403`). Body:

| Field | Required | Rule |
|---|---|---|
| `service_id` | yes | an existing service |
| `priority_level` | yes | `low` \| `normal` \| `urgent` |
| `budget` | no | > 0, two decimals; `null` when empty |
| `location_governorate`, `location_street` | yes | |
| `location_district`, `location_city` | no | |
| `slot_id` | no | a **free** slot; makes the request `direct` and books that slot (Q-004 → D-044, replaces `POST /slots/:id/book`) |

`asset_id` is not collected yet and is stored as `null` (§3.12 row 18 allows it). Creates the request with
`status = open` and its first event. `201 { request: RequestDetail }`. `422` with `fields` for each bad
value, including `fields.slot_id` when the slot was just taken.

### `GET /requests/mine`

**Confirmed** (D-088).

Customer: the requests they sent. Technician: their jobs, which are requests where they hold the accepted bid
or the booked slot (a direct booking waiting for an answer is included). Other account types get `403`.
`{ requests: RequestSummary[] }`, newest first.

### `GET /requests/:id`

**Confirmed** (D-088).

Customer functionality 6 (replaces `GET /requests/:id/events`, D-044). `{ request: RequestDetail }` for the
request's customer, its technician, any technician while it is `open` and `posted` (so they can bid), or the staff account
(every bid and the street, to monitor it; D-064). `404` otherwise.

### `PATCH /requests/:id`

**Confirmed** (D-088).

The customer cancels: body `{ status: "cancelled" }`, allowed while `open` or `assigned`. Pending bids become
`rejected`, a `held` payment becomes `refunded`, and the slot is freed (`slot_id = null`). `200 { request:
RequestDetail }`. `422` once work has started or for any other body. Editing other fields is not drafted.

### `GET /requests/open`

**Confirmed** (D-089).

Technician functionality 4. Technician accounts only. Requests with `status = open` and `request_type =
posted`: `{ requests: (RequestSummary & { my_bid: Bid | null })[] }`, newest first, where `my_bid` is this
technician's own bid on it, in any status.

### `POST /requests/:id/bids`

**Confirmed** (D-089).

Technician functionality 4. Body `{ bid_type: "fixed" | "hourly", proposed_price: > 0, estimated_minutes:
integer > 0 }` (§7.1 C12). For an hourly bid, `proposed_price` is the estimated total, so bids compare.
`201 { bid }` with `status = pending`. `409` if this technician already bid on the request; `422` if the
request is no longer `open`, or with `fields` for bad values; `404` for a direct booking or unknown id.

### `POST /bids/:id/accept`

**Confirmed** (D-088).

Customer functionality 5, `sp_accept_bid`. The request's customer only. The bid becomes `accepted`, every
other `pending` bid on the request `rejected`, the request `assigned`, and an event is added. No payment row
is created here, because `payments.method` is NOT NULL and the customer has not chosen one yet (D-044).
`200 { request: RequestDetail }`. `422` if the request already has a technician.

### `POST /requests/:id/pay`

**Confirmed** (D-088).

Customer functionality 7. Body `{ method: "card" | "wallet", redemption_id? }`. Cash is refused (`422`), because cash cannot
be held in escrow. Allowed when the request is `assigned` and has no live payment. Inserts the `payments`
row: `service_request_id`, `payer_user_id` = the customer, `payee_technician_id` = the request's technician,
`amount` = the accepted bid's `proposed_price` (T2), `status = held`. `201 { request: RequestDetail }`.
`409` when already paid.

`redemption_id` (optional, D-075) uses one of the caller's `pending` redemptions of a `services` reward: it becomes
`fulfilled` with this `payment_id`. The payment's `amount` stays the full bid (the technician is paid in full); the customer
pays `amount` less the discount (`min(discount_egp, amount)`). `422` with `fields.redemption_id` when the redemption isn't the
caller's, is already used, or is for parts orders. Cancelling the request refunds the payment and returns the redemption to
`pending` with `payment_id` `null`. `RequestDetail.payment` carries `discount` (`0` without a reward).

### `POST /requests/:id/accept` · `POST /requests/:id/decline`

**Confirmed** (D-089).

Technician functionality 5, `sp_respond_booking`, for a `direct` request that is still `open` and whose slot
is this technician's. **Accept** takes `{ proposed_price, estimated_minutes }` and records it as the request's
accepted bid (`bid_type = fixed`), so the escrow amount has its source (T2, D-044); the request becomes
`assigned`. `200 { request: RequestDetail }`. **Decline** cancels the request and frees the slot; `204`.
`404` when the booking isn't this technician's; `422` when it was already answered.

### `PATCH /jobs/:id/status`

**Confirmed** (D-089).

Technician functionality 6. `:id` is the `service_request_id`; the request must be this technician's job
(`404` otherwise). Body `{ status }`:

- `in_progress`: from `assigned`, only once the payment is `held` (`422` otherwise).
- `completed`: from `in_progress`, only once the invoice exists (`422` otherwise). `sp_complete_job`: the
  payment becomes `released` and the invoice `paid`. If the technician works for a company, that company's oldest `pending`
  payout bonus is used on the payment (D-076).

Adds the event. `200 { request: RequestDetail }`.

### `POST /jobs/:id/invoice`

**Confirmed** (D-089).

Technician functionality 9. No body. Allowed while the job is `in_progress`. `amount` is the held payment's
amount, so the invoice always matches what escrow releases; `status = submitted`. One per request (§7.1 C25,
`409`). `201 { request: RequestDetail }`.

### `POST /reviews`

**Confirmed** (D-088).

Customer functionality 8. Body: exactly one subject of `customer_id`, `technician_id`, `company_id`,
`part_id`, `service_id` (§7.1 C21), plus `rating` (integer 1–5, C22), `comment` (optional), and the optional
context `service_request_id` / `order_id`. **Drafted so far:** a customer's review of the technician of a
`completed` request (`technician_id` + `service_request_id`). One review per job (`409`); other subjects get
`422` until their pages are built. Updates `technicians.rating_cache` to the average of the technician's
reviews. `201 { review }`.

Also drafted (D-133): `company_id` with the `order_id` of a `delivered` order of the caller (or a `service_request_id` served by one of that company's technicians), and `part_id` with the `order_id` that contained it. One review per order and subject (`409`). Awards `review_written`. `customer_id` and `service_id` still answer `422`.

### `POST /disputes`

D-131. Customer and technician accounts. Body `{ payment_id?, request_id?, reason? }`: at least one of the first two, naming the caller's own payment (as payer or payee technician) or request (as customer or its technician); `reason` is at most 500 characters. The missing id is filled in from the other. `404` when it is not theirs; `409` when a dispute over the same payment or request is `open` or `investigating`. `201 { dispute }` in the `GET /staff/disputes` shape; staff are notified (`dispute_opened`).

### `PATCH /orders/:id/cancel`

D-132. The buyer (customer or technician) cancels an order whose status is `placed`. The payment is `refunded`, stock and a used reward redemption are restored, and the company is notified (`order_cancelled`). `404` when the order is not theirs, `422` once it has shipped or is already cancelled. `200 { order }` in the `GET /orders/mine` shape.

## Account

`PUT /me` serves customers, technicians and staff (D-047, D-073); company accounts edit the same `users` columns with
`PUT /companies/me` and get `403` here. `PUT /me/password` serves everyone. The history endpoints are customers and
technicians only.

### `PUT /me`

Customer functionalities 1 and 10, Technician 11, Admin 1, Support 8 (D-073). Body: any of `first_name`, `last_name`, `phone_number`,
`address_governorate`, `address_district`, `address_city`, `address_street`, `bio`; customers also
`preferred_language` (`en` | `ar`). Names and phone can't be blank; the phone must be unused by another
account (digits with optional spaces or dashes, 8 to 20 digits, D-140). Email is not changed here. `200 { user: User }` (a customer's `User` carries
`preferred_language`). `422 { message, fields }`.

### `PUT /me/password`

`sp_change_password`. Body `{ current_password, new_password }`. `current_password` must match;
`new_password` is at least 8 characters and differs from it. Only the new hash is stored (report §5 item
23). `204`; `422 { message, fields }`.

### `GET /payments/mine`

**Confirmed** (D-088).

Customer functionality 9. Payments the caller made, and for a technician also those paid to them, newest
first. Each is a `payments` row plus `direction` (`out` | `in`), `subject`
`{ type: "request" | "order", id, name, counterpart }` (the service or the company; `counterpart` is the
other person of a job), `invoice` (`{ invoice_id, amount, status, submitted_at }` or `null`) and `discount` (what a
reward took off, `0` if none; D-075). For `direction` `out` the caller paid `amount - discount`. `200 { payments }`.

### `GET /orders/mine`

**Confirmed** (D-088).

Customer functionality 9, Technician 8. Orders the caller placed, newest first: the `orders` row plus
`company { user_id, company_name }`, `items [{ part_id, name, qty, unit_price_at_order }]` and
`payment { payment_id, method, status, discount }`. `200 { orders }`.

## Technician

A signed-in **technician** account (`403` otherwise).

### `GET /technicians/me/slots` · `POST /technicians/me/slots` · `DELETE /technicians/me/slots/:id`

**Confirmed** (D-089).

Technician functionality 3, `sp_set_availability`. `GET`: slots that end today or later, soonest first, each
with `request` (`{ service_request_id, status, service, customer }` when a request holds it, else `null`).
`POST` body `{ start_time, end_time, is_blocked }` (ISO times; `is_blocked` = time off): start in the future,
end after start (§7.1 C07), no overlap with the technician's other slots (C08/C09, `409`).
`201 { slot }`. `DELETE`: `204`; `409` if a request holds the slot (C10); `404` if not theirs.

### `GET /me/technician` · `PUT /me/technician`

**Confirmed** (D-089).

Technician functionality 2. `{ technician: { user_id, bio, is_verified, years_of_experience, is_active,
rating_cache, company_id, pending_company_id, skills: [string], qualifications: [string] } }`. `PUT` takes any
of `years_of_experience` (integer 0–70), `is_active`, `bio`, `skills`, `qualifications`; the lists replace the
stored ones, trimmed and without case-insensitive repeats. `200` with the same shape. `{ is_active }` alone is a valid body: the profile page sends it when the "Taking new work" switch is flipped (D-130). While `is_active` is false the technician is left out of `GET /technicians`, `POST /requests` with their `slot_id` and `POST /requests/:id/bids` answer `422`.

### `GET /me/stats`

**Confirmed** (D-089).

Technician functionality 12. `{ completed_jobs, active_jobs, bookings_waiting, earned, in_escrow, bids_sent,
bids_won, bids_pending, rating_cache, months: [{ month: "YYYY-MM", jobs, earned }] }`, the last six months
by completion month; `earned` counts `released` payments.

## Parts and orders

Customers and technicians.

### `GET /parts`

**Confirmed** (D-089).

Technician functionality 7. Query `q` (matches name, brand, model number or company). Listed parts
(`is_listed`) of companies with `company_type` `supplier_only` or `both`: the `parts` row plus
`company { user_id, company_name }`, `unit_price`, `stock_qty`. `200 { items }`.

### `POST /orders`

**Confirmed** (D-089).

Technician functionality 8, and customers too (report §5 item 24, D-078), `sp_place_order`. One company per order (D-006). Body `{ company_id,
items: [{ part_id, qty }], location_governorate, location_district, location_city, location_street,
method: "card" | "wallet" | "cash", redemption_id? }`. Every line must be listed by that company (`422`) with enough stock
(`409`). Takes the stock, stores `unit_price_at_order`, sets `total_price`, `status = placed`, and creates a
`held` payment to the company. `201 { order }` (the `GET /orders/mine` shape).

`redemption_id` (optional, D-075): a `pending` redemption of an `orders` reward, used as on `POST /requests/:id/pay`; the
company is paid the full `total_price`. A cart split over companies sends it with one order only (the client picks the
largest). Cancelling the order returns the redemption to `pending`.

## Points and badges

**Confirmed** (D-094). The server runs `sp_award_points` at the start of every endpoint here, in the same transaction, so
`earned_now` and `paid_now` list what **that run** granted. Badges and challenges that a domain event already granted
(`sp_complete_job`, a delivered order, a review) appear in `badges[].earned`, the ledger and `challenges[].joined`, but in no
`earned_now`/`paid_now` (BACKEND_HANDOFF.md §3.2 item 5). `POST /rewards/:id/redeem`'s `403` message names who the reward is
for: customers (`services`), technicians and customers (`orders`), companies (`payouts`).

Customer, technician and company accounts (`403` for staff). Report §3.12 rows 28–36, PLAN.md §5, D-068, D-075. Points
come only from badges and challenges; `point_rules` has no rows and no ledger row names a rule. Both endpoints
first grant every badge the account now qualifies for (each once, §7 C27): a `user_badges` row with `points_awarded` and a
`points_ledger` row with the same `delta`, `rule_id` `null`, `source_type` `user_badges` and `source_id` the badge. Each
returns `earned_now`, the ids of badges granted by this call. Before badges, every endpoint here brings the account's challenge
progress up to date and pays any challenge it has just finished (D-069); `GET /me/points` and `GET /challenges` report those
payouts.

### `GET /me/points`

`{ earned_now, paid_now, balance, lifetime, tier, next_tier, tiers, ledger }`. `paid_now`: `[{ challenge_id, title, reward_points }]`. `balance` is the sum of the account's ledger rows,
`lifetime` the sum of its positive rows. `tier` is the highest `tiers` row whose `min_lifetime_points` ≤ `lifetime`,
`next_tier` the one above it or `null`; `tiers` is every tier, lowest first (`privileges` is `{}`: a tier is standing only,
and spending points never lowers it since `lifetime` counts only positive rows). `ledger` is
`[{ ledger_id, delta, reason, source_type, source_id, created_at }]`, newest first.

### `GET /me/badges`

`{ earned_now, badges }`: the `badges` rows whose `category` is the account's `user_type`, each plus `earned`
(`{ earned_date, points_awarded }` from `user_badges`, or `null`) and `progress` (the account's current value of the badge's
`metric`, or `null` when it can't be measured).

### `GET /leaderboard`

PLAN.md §5 item 8 (D-069). Query, all optional: `period` (`month`, the last 30 days, the default; or `all`), `role` (a
`users.user_type` of customer, technician or company; default the caller's; `422` with `fields.role` otherwise), `governorate`
(exact `users.address_governorate`). `{ period, role, governorate, from, governorates, rows, me }`: `rows` are the active
accounts of that type with points in the period, `[{ rank, user, points, tier }]`, most points first, equal points sharing a
rank (1, 2, 2, 4); `user` is a person plus `address_governorate`; `points` the sum of the account's ledger rows in the period;
`tier` from all-time lifetime points. `governorates` lists that type's governorates for the filter; `me` is the caller's row or
`null`.

### `GET /challenges`

PLAN.md §5 item 6 (D-069). `{ challenges, paid_now }`: the challenges the caller's account type can take part in (Q-011), each
the `challenges` row plus `state` (`upcoming`, `running` or `ended`, from `starts_at` and `ends_at`; not stored) and `joined`
(`{ progress, joined_at, completed_at }` from `user_challenges`, or `null`); running first, then upcoming, then ended, each by
`ends_at`. `paid_now`: ids of challenges this call paid.

### `POST /challenges/:id/join`

Enrols the caller (`user_challenges`, progress 0). Progress counts the metric's events from the later of `joined_at` and
`starts_at` up to `ends_at`; reaching `target_value` sets `completed_at` and adds `reward_points` to the ledger once (`rule_id`
`null`, `source_type` `user_challenges`, `source_id` the challenge). `201 { challenge }` in the shape above. `404` for a
challenge the account can't take part in, `409` when already joined, `422` once it has ended.

### `GET /rewards`

D-075. `{ balance, rewards, redemptions }`. `rewards`: the `rewards` rows the caller's account type can use, cheapest first:
`services` and `orders` for customers (D-078), `orders` for technicians, `payouts` for companies (D-076: a bonus on the next payment released to
the company, used automatically, so it never appears in a checkout body).
`redemptions`: the caller's, newest first, each the `redemptions` row plus `reward` (the row) and `payment`
(`{ payment_id, order_id, service_request_id, amount }` once used, else `null`).

### `POST /rewards/:id/redeem`

Spends points on a reward: inserts a `redemptions` row (`status` `pending`, `payment_id` `null`), a ledger row with
`delta` = −`point_cost` (`source_type` `redemptions`, `source_id` the redemption, `reason` "Reward: name"), and takes one
from `stock`, in one transaction. `201 { redemption, balance }`. `404` unknown reward; `403` a reward the account type can't
use; `409` out of stock; `422` when the balance is short ("You need N more points…").

## Chats

**Confirmed** (D-095), with the fake API's rules and messages.

PLAN.md §4 "Common", for every account type (report §2.1, D-072). Tables: `chat_sessions` and `messages` (report §3.12
rows 26–27); `chat_sessions.status` ∈ `open`, `closed`, `archived` and `messages.sender_role` ∈ `i`, `r` (§3.12.2).
A message's author is not stored: `sender_role` `i` is the session's initiator, `r` its receiver. A **person** is the
Staff section's shape. Page: `pages/shared/Messages.jsx`.

A **Chat** is the caller's view of one `chat_sessions` row:

| Field | Source |
|---|---|
| `session_id`, `status`, `created_at`, `updated_at` | `chat_sessions` (`updated_at` = last activity: the newest message) |
| `initiator`, `receiver` | persons for `initiator_id`, `receiver_id` |
| `my_role` | `i` or `r`: which side the caller is |
| `other` | the person on the other side |
| `last_message` | the newest **Message**, or `null` |
| `unread` | the other side's messages with `is_read = false` |

A **Message** is the `messages` row (`session_id`, `message_id`, `sender_role`, `content`, `is_read`, `created_at`,
`updated_at`) plus `mine` (`sender_role` = the caller's role).

### `GET /chats`

`{ chats: [Chat] }`, the sessions the caller is in, most recently active first.

### `POST /chats`

Body `{ receiver_id, content }`, or `{ to_support: true, content }` to reach TechSync staff (the server picks a staff
account: one with `role` `support` if any, else any active staff account). Creates the session (`initiator_id` = the
caller, `status` `open`) and its first message in one transaction, so a session is never empty. If the caller already
has an **open** session with that person, whoever started it, the message is added to it instead. `422` with
`fields.content` when `content` is blank (C23), with `fields.receiver_id` when the receiver is the caller (C24), does not
exist or is disabled. `201 { chat }` for a new session, `200 { chat }` when an open one was reused.

### `GET /chats/:id/messages`

`{ chat, messages: [Message] }`, oldest first. Marks the other side's messages read (`is_read = true`), so `chat.unread`
is `0`. `404` when the session doesn't exist **or the caller is not in it** (ids don't leak).

### `POST /chats/:id/messages`

Body `{ content }`. Adds a message as the caller (`message_id` from T6, `sender_role` from the caller's side, so T5
holds) and sets the session's `updated_at`. `422` with `fields.content` when blank, `422` when the session is not
`open`, `404` as above. `201 { message, chat }`.

### `PATCH /chats/:id`

Q-012 (D-075). Either participant closes or archives the session. Body `{ status: "closed" | "archived" }`. Allowed moves:
`open` → `closed` or `archived`, `closed` → `archived`; nothing reopens a session (start a new one with `POST /chats`).
`422` with `fields.status` for any other value, `422` for a move not allowed, `404` as above. `200 { chat }`.

## Notifications

**Confirmed** (D-106), with the fake API's rules and messages (`client/src/mocks/handlers/notifications.js`).

PLAN.md §4 "Common", for every account type (report §2 "view notifications generated for them by bids, awards,
releases, and tier changes"). Table: `notifications` (report §3.12 row 40); `kind` values: report §3.12.2. Shown by
the header's bell (`components/layout/NotificationBell.jsx`; report §7.4 "unread badge in the header").

A **Notification** is the row without its `user_id`: `notification_id`, `kind`, `payload`, `is_read`, `created_at`.
Who gets each kind, what writes it, and its `payload`:

| `kind` | Sent to | Written by | `payload` |
|---|---|---|---|
| `bid_received` | the request's customer | `POST /requests/:id/bids` | `service_request_id`, `bid_id` |
| `bid_accepted` | the winning technician | `sp_accept_bid` | `service_request_id`, `bid_id` |
| `booking_accepted`, `booking_declined` | the customer | `sp_respond_booking` | `service_request_id` |
| `job_completed` | the customer | `sp_complete_job` | `service_request_id` |
| `payment_released` | the technician | `sp_complete_job` | `service_request_id` |
| `order_placed` | the selling company | `sp_place_order` | `order_id` |
| `badge_earned` | the earner | `sp_award_points` (021) | `badge_id`, `name` |
| `challenge_completed` | the earner | `sp_award_points` (021) | `challenge_id`, `title` |
| `tier_changed` | the earner | `sp_award_points` (021) | `tier_name` (the new tier) |

The server grants awards at the domain event and the fake API at the next points read (D-094), so award
notifications can arrive at different moments on the two sides; the other kinds are written at the same step.

### `GET /me/notifications`

`{ notifications: [Notification], unread }`: the caller's 50 newest, newest first (`created_at`, then
`notification_id`), and how many of all theirs are unread.

### `PATCH /me/notifications/:id`

Body `{ is_read: boolean }`. `200 { notification: Notification, unread }`. `422` "Some details need fixing." with
`fields.is_read` "Send true or false."; `404` "No notification with that number." for an id that is not the caller's.

### `POST /me/notifications/read-all`

Marks every notification of the caller read. `200 { unread: 0 }`.

## Reports

**Confirmed** (D-092): served from the `019` views, with the fake API's shapes, rounding and messages. A `from` or
`to` that is not a `YYYY-MM-DD` day is `422` with `fields.from` / `fields.to`.

Admin functionalities 3 and 4 (report §2.5; `PLAN.md` §3.3; DECISIONS D-060). Staff only: any other account
gets `403`. Each report stands for one `v_rep_*` view. Every endpoint takes optional `?from=YYYY-MM-DD` and
`?to=YYYY-MM-DD` (both ends kept), applied to the report's own date column: `payments.created_at`,
`service_requests.created_at`, `reviews.review_date`, `users.created_at`, `orders.order_date` or
`points_ledger.created_at`. A statistic over no rows is `null`, never `0`.

**Stats**: `{ count, sum, min, max, avg }`.

### `GET /reports`

The reports page's list in one call: `{ managerial: { <key>: <the managerial body below> }, detailed: {
order_lines: { rows, delivered }, service_jobs: { rows, completed }, points_ledger: { rows, awards } } }`.

### `GET /reports/managerial/:key`

`404` for an unknown key. Bodies:

| key | view | body |
|---|---|---|
| `revenue` | `v_rep_revenue` | Stats over held and released `payments.amount`, plus `services_sum`, `parts_sum`, `months: [{ month: "YYYY-MM", count, sum }]` |
| `jobs` | `v_rep_jobs` | `total`, `by_status: [{ status, count }]` (every §3.12.2 status), `completed`, `completion_hours: { min, max, avg }` (first `open` event to `completed` event) |
| `ratings` | `v_rep_ratings` | Stats over `reviews.rating`, plus `technicians: [{ technician_id, name, reviews, avg, min, max }]` |
| `bids` | `v_rep_bids` | `bids`, `requests_with_bids`, `avg_per_request`, `price` (stats over `proposed_price`), `accepted`, `acceptance_rate` (0–1), `per_request: [{ service_request_id, service, bids, avg_price, min_price }]` |
| `users` | `v_rep_users` | `total`, `verified`, `active`, `by_type: [{ user_type, count }]`, `by_governorate: [{ governorate, count }]` |
| `escrow` | `v_rep_escrow` | `by_status: [{ status, ...stats }]` (every `payments.status`), `disputes`, `open_disputes` (`open` or `investigating`) |
| `points` | `v_rep_points` | `issued`, `spent` (negative: points spent on rewards), `entries`, `users`, `all_users`, `avg_per_user`, `by_source: [{ source_type, count, points }]` (`user_badges`, `user_challenges`, `redemptions`; D-075), `by_role: [{ user_type, points }]`, `top: [{ user_id, name, user_type, points }]` (five) |
| `tiers` | `v_rep_tiers` | `users`, `lifetime` (stats over each account's awarded points), `by_tier: [{ tier_name, min_lifetime_points, users, avg_lifetime }]` |

`name` is a company's `company_name`, or a person's first and last name.

### `GET /reports/detailed/:key`

Without `group_by`: `{ rows: [...] }`, one per row of the view. With `?group_by=<column>`: `{ group_by, groups:
[{ group, rows, count, sum, min, max, avg }] }`, the stats taken over the report's measure; `422` for a
column the report cannot be grouped by. Sorting is done on the page.

| key | view | row | group_by | measure |
|---|---|---|---|---|
| `order_lines` | `v_rep_order_lines` | `order_id, order_date, status, company, part, qty, unit_price_at_order, line_total` | `company`, `part`, `status` | `line_total` |
| `service_jobs` | `v_rep_service_jobs` | `service_request_id, created_at, customer, technician, service, category, governorate, status, amount` (`amount`: the accepted bid's `proposed_price`, else `null`) | `category`, `governorate`, `status`, `technician` | `amount` |
| `points_ledger` | `v_rep_points_ledger` | `ledger_id, created_at, user, user_type, delta, reason, source_type, source_id, balance` (`balance`: the account's running total) | `user`, `source` | `delta` |

## Staff

**Confirmed** (D-096), with the fake API's rules and messages: every endpoint here and under "Staff: points rules" answers
`403` "Only staff can do this." to any other account.

Served to the one staff account (D-059), whatever its `staff.role`: every endpoint here answers `403` to anyone
else. A **person** is `{ user_id, user_type, first_name, last_name, company_name }` (`company_name` only for a
company). Pages: `pages/staff/{Overview,Users,Disputes,Tickets,Admins}.jsx` (D-063), `pages/staff/Requests.jsx` (D-064), `pages/staff/Payments.jsx` (D-066), `pages/staff/RuleBuilder.jsx` (D-070).

### `GET /staff/users`

`?type=<users.user_type>` and `?q=` (name, email or phone) narrow it. `{ users: [...] }`, each the public user
row plus, for a technician, `rating_cache` and `company_name` (the company they work for, else `null`), and for
staff `role`, `privilege` and `department_shift`.

### `GET /support/users/:id`

`{ user, activity, history }`. `user` is the row above plus, by type: technician `years_of_experience`, `skills`
(service names), `jobs_done`, `earned`; company `registration_number`, `tax_number`, `orders_sold`,
`technicians`, `earned`; customer `requests`. `activity`: `{ orders_placed, paid, reviews_written, tickets,
points, tier }`. `history`: the account's `staff_manages_user` rows, newest first, each with `staff` (a person).

### `PATCH /staff/users/:id`

Body `{ is_active?, is_verified? }`. Each change writes a `staff_manages_user` row whose `action` is `verified`,
`unverified`, `deactivated` or `reactivated` (Q-009). `422` when staff try to disable their own account.
Returns the same body as `GET /support/users/:id`.

### `POST /staff/admins`

Body `{ first_name, last_name, email, phone_number, password, department_shift }` (`sp_create_admin`). Creates
the `users` row (`user_type` `staff`, verified) and its `staff` row with `role` `admin`. `422` with `fields`
for a missing field or a password under 8 characters, `409` with `fields.email` or `fields.phone_number` when
another account uses it. `201 { user }`, the user in the `GET /staff/users` shape.

### `GET /staff/payments`

Admin functionality 6 (D-066). `{ payments: [...] }`, newest first: the `payments` row plus `payer` and `payee` (persons;
`payee` is the technician or company paid, `null` when neither is set), `request` (`{ service_request_id, status, service }`,
`service` the service's name, or `null`), `order` (`{ order_id, status }` or `null`) and `dispute` (`{ dispute_id, status }` of
the newest `disputes` row over this payment or its request, or `null`). Each also has `discount` (what a reward took off what the payer paid, `0` if none; D-075) and `bonus` (a payout bonus TechSync added for the paid company, `0` if none; D-076). Statuses and methods: report §3.12.2. The page
totals, charts and filters the list itself.

### `GET /staff/disputes`

`{ disputes: [...] }`: the `disputes` row plus `raised_by` (a person), `payment` (the row plus `payee`, a
person, or `null`), `request` (`{ service_request_id, status, service, events }`, `events` the request's status
events, or `null`) and `order` (`{ order_id, status, order_date, company }`, or `null`).

### `PATCH /staff/disputes/:id`

Body `{ status, resolution, payment_action? }`. Moves (report §3.12.2): `open` → `investigating`, `resolved` or `rejected`;
`investigating` → `resolved` or `rejected`. `resolved` and `rejected` need a `resolution` (`422` with
`fields.resolution`) and set `resolved_at`. `payment_action` (`none` default, `refund` or `release`, D-131) moves a `held` payment when the dispute is resolved, writes an audit row and notifies the raiser (`dispute_updated`). Returns `{ dispute }` in the shape above.

### `GET /support/requests`

Support functionality 3 (D-064). `{ requests: [...] }`, newest first: every service request as a **RequestSummary**
("Job loop") plus `dispute`, `{ dispute_id, status }` of the newest `disputes` row whose `request_id` is this request or
whose `payment_id` is one of its payments, else `null`. The page filters and searches the list itself. One request in
full comes from `GET /requests/:id`.

### `GET /support/tickets`

`{ tickets: [...] }`, newest first: the `support_tickets` row plus `author` and `assigned_to` (persons, or `null`).

### `PATCH /support/tickets/:id`

Body `{ status?, assign_to_me?, is_escalated? }`. Moves: `open` → `in_progress`, `resolved` or `closed`;
`in_progress` → `resolved` or `closed`; `resolved` → `closed`. `resolved` and `closed` set `closed_at`;
`in_progress` assigns the caller if nobody has it. `assign_to_me` sets `assigned_staff_id` to the caller. A
finished ticket can't be escalated (`422`). Returns `{ ticket }` in the shape above.

### `GET /staff/audit`

PLAN.md §4 "Staff", §5 item 8 (endpoint only: the frontend has no audit page, D-059). `{ logs: [...] }`, newest first: every
`audit_logs` row (report §3.12 row 39) plus `actor` (a person, or `null` when the row has no actor). Today only
`sp_create_admin` writes rows (`action` `create_admin`). The fake API has no handler for it.

## Staff: points rules

The rule builder (PLAN.md §5 item 8, D-070, D-075), staff only (`403` otherwise). Report §3.12 rows 28, 33 and 35. Every change
applies from now on: existing `points_ledger`, `user_badges` and `redemptions` rows are never rewritten. Validation failures are `422` with
`fields` named after the body fields below.

### `GET /staff/rewards` · `POST /staff/rewards` · `PATCH /staff/rewards/:id` · `DELETE /staff/rewards/:id`

D-075 (replaces D-070's `/staff/point-rules`, which no longer exist). `GET`: `{ rewards }`, every `rewards` row plus
`redeemed` (its `redemptions` rows) and `waiting` (those still `pending`). Body `{ name, point_cost, discount_egp, applies_to,
stock }`: `name` 1–60 characters, unique ignoring case; `point_cost` whole points 1–10,000; `discount_egp` above 0 and at most
100,000, two decimals; `applies_to` `services`, `orders` or `payouts`; `stock` a whole number from 0 (0 stops selling it; holders keep
theirs). Once anyone has bought a reward, `discount_egp` and `applies_to` are fixed (`422`) and it can't be deleted (`409`).
`POST` `201 { reward }`, `PATCH` `200 { reward }`, `DELETE` `204`; `404` for an unknown id.

### `GET /staff/badges` · `POST /staff/badges` · `PATCH /staff/badges/:id` · `DELETE /staff/badges/:id`

`GET`: `{ badges, metrics }`. `badges`: every `badges` row plus `holders` (count of `user_badges` rows). `metrics`:
`[{ metric, for }]`, the metrics a new badge can use and the account types (`for`) each applies to (Q-010).
`POST` and `PATCH` body `{ name, criteria, category, tier_label, metric, threshold, points_value, icon_url }`: `name` up to 60
characters and unique (case ignored); `category` `customer`, `technician` or `company`; `tier_label` `Bronze`, `Silver`, `Gold`
or `Royal`; `metric` one of `metrics` whose `for` includes `category`; `threshold` a whole number 1–100,000 (at most 100 for
`on_time_percent`, exactly 1 for `verified`); `points_value` 0–10,000; `icon_url` `/badges/<slug>.svg`, unique (`fields.icon_url`
when another badge has it). `prerequisite_badge_id` is `null` for a new badge. When anyone holds the badge, a `PATCH` that
changes `category`, `metric` or `threshold` is `422` with those fields. `POST` → `201 { badge }`, `PATCH` → `{ badge }`, in the
`GET` shape. `DELETE` → `204`, or `409` when anyone holds it. A new or changed badge is granted to accounts that qualify the next
time their points are read (as in "Points and badges").

### `GET /staff/challenges` · `POST /staff/challenges` · `PATCH /staff/challenges/:id` · `DELETE /staff/challenges/:id`

`GET`: `{ challenges, metrics }`. `challenges`: every `challenges` row, newest `starts_at` first, plus `state` (as in
`GET /challenges`), `joined` and `completed` (counts of `user_challenges` rows, and of those with `completed_at`), and `open_to`
(the account types its metric applies to, Q-011). `metrics`: `[{ metric, for }]`.
`POST` and `PATCH` body `{ title, metric, target_value, reward_points, starts_at, ends_at }`: `title` up to 60 characters;
`metric` one of `metrics`; `target_value` 1–10,000; `reward_points` 1–10,000; `starts_at` and `ends_at` days (`YYYY-MM-DD`),
stored as the first moment of the first day and the last moment of the last (`T23:59:59.999Z`); the last day may not come before
the first. Once anyone has joined, a `PATCH` that changes `metric`, `target_value` or `starts_at` is `422` with those fields;
the title, reward and last day can still change. `POST` → `201 { challenge }`, `PATCH` → `{ challenge }`, in the `GET` shape.
`DELETE` → `204`, or `409` when anyone has joined.
