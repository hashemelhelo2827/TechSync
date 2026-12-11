# API contract

The request and response shape of every `PLAN.md` §4 endpoint, for the client (DECISIONS D-024).
This file is a **projection of §4**: it never adds an endpoint, and when the two disagree §4 wins.
Field names are the column names of report §3.12; allowed values are report §3.12.2.

> **Status: draft from the frontend (DECISIONS D-033).** The client and its fake API
> (`client/src/mocks/`) use these shapes today. The server owner (Hashem, W4) confirms each
> section or changes it here first; the client then follows in the same pull request.
> A section marked **confirmed** is binding for both sides.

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
| `role` | `user_type = staff` | `staff.role` |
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

### `PATCH /companies/me/orders/:id`

Company functionality 6, fulfilment (D-035). Body `{ "status": "shipped" | "delivered" | "cancelled" }`.
Allowed moves: `placed → shipped`, `placed → cancelled`, `shipped → delivered`. Returns
`{ "order": Order }`. `404` if the order is not this company's; `422` for any other move.
Settles the order's payment (D-047): `delivered` makes it `released`; `cancelled` makes it `refunded` and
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

Any signed-in user. `{ categories: [{ category_id, name, default_duration_minutes }], services: [{ service_id,
category_id, name, base_price, estimated_duration_minutes }] }`. The request form needs `service_id`
(§3.12 row 18, NOT NULL); added to `PLAN.md` §4 by D-044.

### `GET /technicians`

Customer functionality 2. Query, all optional: `skill` (part of a skill, case-insensitive; the server uses the
trigram index, D-011), `governorate` (exact `users.address_governorate`), `min_rating` (number;
`rating_cache >=`), `available=true` (a free slot in the next 7 days). Only active technicians
(`users.is_active` and `technicians.is_active`). Returns `{ technicians: TechnicianCard[] }`, highest
`rating_cache` first (unrated last), then most `finished_jobs`.

### `GET /technicians/:id`

Customer functionalities 4 and 5. `{ technician: TechnicianCard & { qualifications: string[] }, reviews:
[{ review_id, rating, comment, review_date, service_request_id, reviewer: Person }], slots: [{ slot_id,
start_time, end_time }] }`. `reviews` are those whose subject is this technician, newest first; `slots` are
the free ones, soonest first. `404` for an unknown id.

### `POST /requests`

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

Customer: the requests they sent. Technician: their jobs, which are requests where they hold the accepted bid
or the booked slot (a direct booking waiting for an answer is included). Other account types get `403`.
`{ requests: RequestSummary[] }`, newest first.

### `GET /requests/:id`

Customer functionality 6 (replaces `GET /requests/:id/events`, D-044). `{ request: RequestDetail }` for the
request's customer, its technician, or any technician while it is `open` and `posted` (so they can bid).
`404` otherwise.

### `PATCH /requests/:id`

The customer cancels: body `{ status: "cancelled" }`, allowed while `open` or `assigned`. Pending bids become
`rejected`, a `held` payment becomes `refunded`, and the slot is freed (`slot_id = null`). `200 { request:
RequestDetail }`. `422` once work has started or for any other body. Editing other fields is not drafted.

### `GET /requests/open`

Technician functionality 4. Technician accounts only. Requests with `status = open` and `request_type =
posted`: `{ requests: (RequestSummary & { my_bid: Bid | null })[] }`, newest first, where `my_bid` is this
technician's own bid on it, in any status.

### `POST /requests/:id/bids`

Technician functionality 4. Body `{ bid_type: "fixed" | "hourly", proposed_price: > 0, estimated_minutes:
integer > 0 }` (§7.1 C12). For an hourly bid, `proposed_price` is the estimated total, so bids compare.
`201 { bid }` with `status = pending`. `409` if this technician already bid on the request; `422` if the
request is no longer `open`, or with `fields` for bad values; `404` for a direct booking or unknown id.

### `POST /bids/:id/accept`

Customer functionality 5, `sp_accept_bid`. The request's customer only. The bid becomes `accepted`, every
other `pending` bid on the request `rejected`, the request `assigned`, and an event is added. No payment row
is created here, because `payments.method` is NOT NULL and the customer has not chosen one yet (D-044).
`200 { request: RequestDetail }`. `422` if the request already has a technician.

### `POST /requests/:id/pay`

Customer functionality 7. Body `{ method: "card" | "wallet" }`. Cash is refused (`422`), because cash cannot
be held in escrow. Allowed when the request is `assigned` and has no live payment. Inserts the `payments`
row: `service_request_id`, `payer_user_id` = the customer, `payee_technician_id` = the request's technician,
`amount` = the accepted bid's `proposed_price` (T2), `status = held`. `201 { request: RequestDetail }`.
`409` when already paid.

### `POST /requests/:id/accept` · `POST /requests/:id/decline`

Technician functionality 5, `sp_respond_booking`, for a `direct` request that is still `open` and whose slot
is this technician's. **Accept** takes `{ proposed_price, estimated_minutes }` and records it as the request's
accepted bid (`bid_type = fixed`), so the escrow amount has its source (T2, D-044); the request becomes
`assigned`. `200 { request: RequestDetail }`. **Decline** cancels the request and frees the slot; `204`.
`404` when the booking isn't this technician's; `422` when it was already answered.

### `PATCH /jobs/:id/status`

Technician functionality 6. `:id` is the `service_request_id`; the request must be this technician's job
(`404` otherwise). Body `{ status }`:

- `in_progress`: from `assigned`, only once the payment is `held` (`422` otherwise).
- `completed`: from `in_progress`, only once the invoice exists (`422` otherwise). `sp_complete_job`: the
  payment becomes `released` and the invoice `paid`.

Adds the event. `200 { request: RequestDetail }`.

### `POST /jobs/:id/invoice`

Technician functionality 9. No body. Allowed while the job is `in_progress`. `amount` is the held payment's
amount, so the invoice always matches what escrow releases; `status = submitted`. One per request (§7.1 C25,
`409`). `201 { request: RequestDetail }`.

### `POST /reviews`

Customer functionality 8. Body: exactly one subject of `customer_id`, `technician_id`, `company_id`,
`part_id`, `service_id` (§7.1 C21), plus `rating` (integer 1–5, C22), `comment` (optional), and the optional
context `service_request_id` / `order_id`. **Drafted so far:** a customer's review of the technician of a
`completed` request (`technician_id` + `service_request_id`). One review per job (`409`); other subjects get
`422` until their pages are built. Updates `technicians.rating_cache` to the average of the technician's
reviews. `201 { review }`.

## Account

Customers and technicians (D-047). Company accounts edit their details with `PUT /companies/me`; staff are
`403`.

### `PUT /me`

Customer functionalities 1 and 10, Technician 11. Body: any of `first_name`, `last_name`, `phone_number`,
`address_governorate`, `address_district`, `address_city`, `address_street`, `bio`; customers also
`preferred_language` (`en` | `ar`). Names and phone can't be blank; the phone must be unused by another
account. Email is not changed here. `200 { user: User }` (a customer's `User` carries
`preferred_language`). `422 { message, fields }`.

### `PUT /me/password`

`sp_change_password`. Body `{ current_password, new_password }`. `current_password` must match;
`new_password` is at least 8 characters and differs from it. Only the new hash is stored (report §5 item
23). `204`; `422 { message, fields }`.

### `GET /payments/mine`

Customer functionality 9. Payments the caller made, and for a technician also those paid to them, newest
first. Each is a `payments` row plus `direction` (`out` | `in`), `subject`
`{ type: "request" | "order", id, name, counterpart }` (the service or the company; `counterpart` is the
other person of a job) and `invoice` (`{ invoice_id, amount, status, submitted_at }` or `null`).
`200 { payments }`.

### `GET /orders/mine`

Customer functionality 9, Technician 8. Orders the caller placed, newest first: the `orders` row plus
`company { user_id, company_name }`, `items [{ part_id, name, qty, unit_price_at_order }]` and
`payment { payment_id, method, status }`. `200 { orders }`.

## Technician

A signed-in **technician** account (`403` otherwise).

### `GET /technicians/me/slots` · `POST /technicians/me/slots` · `DELETE /technicians/me/slots/:id`

Technician functionality 3, `sp_set_availability`. `GET`: slots that end today or later, soonest first, each
with `request` (`{ service_request_id, status, service, customer }` when a request holds it, else `null`).
`POST` body `{ start_time, end_time, is_blocked }` (ISO times; `is_blocked` = time off): start in the future,
end after start (§7.1 C07), no overlap with the technician's other slots (C08/C09, `409`).
`201 { slot }`. `DELETE`: `204`; `409` if a request holds the slot (C10); `404` if not theirs.

### `GET /me/technician` · `PUT /me/technician`

Technician functionality 2. `{ technician: { user_id, bio, is_verified, years_of_experience, is_active,
rating_cache, company_id, pending_company_id, skills: [string], qualifications: [string] } }`. `PUT` takes any
of `years_of_experience` (integer 0–70), `is_active`, `bio`, `skills`, `qualifications`; the lists replace the
stored ones, trimmed and without case-insensitive repeats. `200` with the same shape.

### `GET /me/stats`

Technician functionality 12. `{ completed_jobs, active_jobs, bookings_waiting, earned, in_escrow, bids_sent,
bids_won, bids_pending, rating_cache, months: [{ month: "YYYY-MM", jobs, earned }] }`, the last six months
by completion month; `earned` counts `released` payments.

## Parts and orders

Customers and technicians.

### `GET /parts`

Technician functionality 7. Query `q` (matches name, brand, model number or company). Listed parts
(`is_listed`) of companies with `company_type` `supplier_only` or `both`: the `parts` row plus
`company { user_id, company_name }`, `unit_price`, `stock_qty`. `200 { items }`.

### `POST /orders`

Technician functionality 8, `sp_place_order`. One company per order (D-006). Body `{ company_id,
items: [{ part_id, qty }], location_governorate, location_district, location_city, location_street,
method: "card" | "wallet" | "cash" }`. Every line must be listed by that company (`422`) with enough stock
(`409`). Takes the stock, stores `unit_price_at_order`, sets `total_price`, `status = placed`, and creates a
`held` payment to the company. `201 { order }` (the `GET /orders/mine` shape).

