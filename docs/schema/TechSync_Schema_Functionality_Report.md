# Cairo University — Faculty of Engineering — Computer Engineering Department

**SEM — Team 15**

**Introduction to Database Systems**

**Project Name:** Technicians and Maintenance Services Web Platform
**Report Title:** Schema & Functionality Report (Design Phase — Revised)
**Team Number:** 15

| Name | Sec | ID | Email |
|---|---|---|---|
| يوسف هشام محمد فراز محمد | 2 | 91250920 | yosefhesham9151@gmail.com |
| هاشم محمد عبدالحميد محمد | 2 | 91250834 | hashemelhelo3@gmail.com |
| معاذ عمرو محمد الامير | 2 | 91250759 | moaz36058@gmail.com |
| مصطفى هاني محمد الشاذلي | 2 | 91250756 | mustafa.hany10@gmail.com |

**Date:** November 19, 2026
**Revised:** December 9, 2026

---

## Contents

1. Problem Definition
2. System Users and Privileges
   - 2.1 Functionalities common to all users
   - 2.2 Customer (10 Functionalities)
   - 2.3 Technician (12 Functionalities)
   - 2.4 Supplier (8 Functionalities)
   - 2.5 Admin (8 Functionalities)
   - 2.6 Support Staff (8 Functionalities)
   - 2.7 Company (5 Functionalities)
3. Entity Types and Attributes
   - 3.1–3.10 attributes, grouped by area
   - 3.11 Name map: report name to SQL table
   - 3.12 Column contract, status domains
4. Relationships
5. Assumptions and Restrictions
6. Revision Notes
7. Constraints, Deletes and Indexes
   - 7.1 Declarative constraints
   - 7.2 Triggers
   - 7.3 Delete and update matrix
   - 7.4 Indexes
   - 7.5 Required extensions

---

## 1. Problem Definition

This project proposes a specialized digital platform that bridges the gap between everyday consumers, certified technicians, and hardware suppliers — functioning similarly to a freelance marketplace but dedicated to technical and maintenance services. When a user encounters a household or automotive breakdown, the platform allows them to seamlessly search for, hire, and securely connect with nearby qualified technicians. Customers can either post service requests and receive bids from technicians or directly book technicians from their profiles based on availability and qualifications.

Beyond service matching, the ecosystem connects technicians directly with companies that supply replacement parts and professional tools on demand, while empowering those companies with inventory tracking to monitor stock availability in real time. Operating strictly as a trusted intermediary, the platform focuses on trust, quality assurance, and financial security rather than direct logistics or physical repairs. It provides a secure escrow and payment guarantee system that protects all parties, ensuring technicians are compensated fairly upon successful service delivery while giving customers peace of mind.

Finally, the platform rewards participation. Users earn **badges** for completed jobs, fulfilled orders, well-rated work, and other verified milestones, and every badge is worth **Royal Points**; time-bound challenges pay points too. Points set a user's **tier** and are spent on **rewards**: discounts taken off a service payment or a parts order at checkout, or, for a company, a bonus added to the next payment it receives. Badge criteria, point values and rewards are data, so no bonus is granted by hard-coded logic, and every award and every spend is written to an append-only ledger that traces each point back to the badge, challenge or reward behind it.

By streamlining discovery, professional verification, payment security, and recognition across the entire maintenance service chain, the platform creates a transparent, highly efficient marketplace for local technical labor and supply.

---

## 2. System Users and Privileges

Every user account is an instance of the general **user** entity, which is specialized into subtypes (a disjoint, partial specialization), so a user belongs to exactly one type.

The platform is described through **six functional roles**, because that is how the work is presented to users and how the requirements are stated: Customer, Technician, Supplier, Admin, Support, and Company. In the database these six roles map onto **four account types**, which is the number the project permits:

| Functional role | Account type in the schema | How it is distinguished |
|---|---|---|
| Customer | `customer` | subtype row under `user` |
| Technician | `technician` | subtype row under `user` |
| Supplier | `company` | a company whose `company_type` is `supplier_only` or `both` |
| Admin | `staff` | `staff.role = 'admin'` |
| Support | `staff` | `staff.role = 'support'` |
| Company | `company` | a company whose `company_type` is `technician_only`, `supplier_only`, or `both` |

This gives the four account types **Customer · Technician · Company · Staff**. Supplier is not a separate account type: selling parts is a capability of a company account, recorded by the `company_type` attribute and the parts it lists. Admin and Support are not separate account types either: both are `Staff`, told apart by the `role` attribute and the privileges attached to it.

| User | Description | Entity |
|---|---|---|
| Customer | End users seeking technical services for household or automotive repairs | `customer` |
| Technician | Certified professionals providing technical and maintenance services | `technician` |
| Supplier | Hardware vendors and parts distributors, implemented as a company with supplier capability | `company` (supplier capability) |
| Admin | Platform administrators managing system operations | `staff` (`role = admin`) |
| Support | Customer support staff handling inquiries and disputes | `staff` (`role = support`) |
| Company | Registered businesses that group technicians, sell parts, or both under one company account | `company` |

---

## 2.1 Functionalities common to all users

Every user has a unique ID, a unique email and a unique phone number, and logs in with a hashed password that is never stored in plain text. A user has one saved address, a verification state, and an active/disabled flag.

In addition to the functionalities listed for each role below, **all users** can:

- Start chat sessions with other users and exchange messages. Each session records **who started it**, so the interface can show the initiator and the receiver of every conversation.
- View the badges they have earned and the points balance they produced, and spend points on rewards: discounts used when paying for a service (customers) or ordering parts (technicians), or a bonus on the next payment a company receives (companies).
- Change their password and manage their account settings.
- View notifications generated for them by bids, awards, releases, and tier changes.

---

## 2.2 Customer (10 Functionalities)

1. Register/Login with account creation and profile setup
2. Search technicians by skill, location, rating, and availability
3. Post service requests with details, budget, priority level, and location
4. View technician profiles, qualifications, and customer reviews
5. Book a technician directly from their availability schedule, or accept a technician's bid
6. Track service request status and real-time progress
7. Make secure payments through the escrow system
8. Rate and review technicians after service completion
9. View transaction history, invoices, and order tracking
10. Change password and manage profile information

---

## 2.3 Technician (12 Functionalities)

1. Register/Login with skill and qualification verification
2. Create and update a professional profile with certifications and experience
3. Set availability calendar and manage time slots for customer booking
4. Browse posted service requests and submit competitive bids
5. Accept or decline service requests and customer bookings
6. Manage assigned service requests and track progress
7. Search and browse the parts catalog for parts and professional tools
8. Place and track supply orders with companies
9. Submit invoices and request payment from customers
10. View customer reviews, ratings, and earned achievement badges
11. Change password and update profile
12. View performance statistics and gamification achievements

---

## 2.4 Supplier (8 Functionalities)

Supplier is the parts-selling role, delivered by a company account with supplier capability.

1. Register/Login with company verification
2. Create and update company profile with location and contact details
3. Post product catalog with parts, tools, and equipment specifications
4. Set unit prices and manage stock quantities for inventory
5. Track inventory levels and configure reorder thresholds
6. Receive purchase orders from technicians and update fulfillment status
7. View sales reports, order history, and performance analytics
8. Change password and manage account settings

---

## 2.5 Admin (8 Functionalities)

Admin is a `staff` account with `role = admin`.

1. Login and manage administrator account
2. Create additional admin accounts and manage their permissions
3. Generate managerial reports with overall statistics (min, max, avg, total counts)
4. Generate detailed statistical reports with grouping and sorting by location, technician performance, user types, and revenue
5. Manage user accounts (enable/disable, verify qualifications, approve profiles)
6. Monitor transactions, disputes, escrow status, and payment flows
7. Change password and manage account security
8. View audit logs and platform-wide analytics

---

## 2.6 Support Staff (8 Functionalities)

Support is a `staff` account with `role = support`.

1. Login to the support dashboard with appropriate access controls
2. View and manage customer support tickets and complaints
3. Monitor service requests and transaction disputes
4. Assist customers with account issues, payment problems, and technical difficulties
5. Escalate critical issues to administrators when necessary
6. View platform analytics and reports in read-only mode
7. Generate customer service reports and feedback summaries
8. Change password and manage support account settings

---

## 2.7 Company (5 Functionalities)

1. Maintain the company profile: registration number, tax number, website, category, company type, and owner name
2. Link technicians to the company, according to the company type (technician only, supplier only, or both). Supplier capability is expressed through the company's own parts inventory rather than through a separate supplier entity, because a supplier is now a company account.
3. Monitor the schedules, bids, and finished jobs of its technicians, and the inventory and orders of its supplier side
4. View the reviews and ratings received by its technicians and for its parts
5. Change password and manage account settings

---

## 3. Entity Types and Attributes

This section is the authoritative description of the data model. **Every attribute below carries a source tag**, so it is always clear what belonged to the original design and what this revision changed.

| Tag | Meaning |
|---|---|
| **D** | Documented. Present in the original design. |
| **E** | Added because of one of the seven review edits. |
| **F** | Missing from the original design and closed here; identified during the review. |
| **D→F** | Documented, but corrected or removed in this revision. |
| **N** | New. Introduced by us for the implementation; not part of the original design at all. |

Entity, attribute and relationship names are kept **exactly as in the original design**, so documented names never change. Two consequences are handled explicitly: reserved words are listed with their implementation names in §3.10, and every added relation is tagged **N**.

The original design has 18 entity types: one supertype, five subtypes, two weak entities, and ten other strong entities. This revision has **40 relations**. All 18 appear in the tables below; the one type that was absorbed rather than kept (`Supplier`) is noted at the end of §3.1, and every addition is tagged **N**.

### 3.1 Accounts

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `user` | `user_id` | Key | D | Surrogate key, inherited by every subtype. |
| | `email` | Key (candidate) | D | Unique; used for login and contact. |
| | `phone_number` | Simple, unique | D | Unique by assumption 10. |
| | `hashed_password` | Simple | D | Only the hash is stored; no plaintext password exists anywhere. |
| | `user name` | Composite | D | First name + last name, so sorting and searching by last name is possible. |
| | `address` | Composite | D | District, city, street. One saved address per user. |
| | `governorate` | Component of `address` | F | The saved address had no governorate while `Location` did; added for consistency; the job location already had one. |
| | `is verified` | Simple (boolean) | D | Set by staff when an identity or qualification is checked. |
| | `Bio` | Simple | D | Free-text profile description. |
| | `AverageRating` | Derived | D | Average of the `REVIEW` ratings about this user; never stored. |
| | `created_at`, `updated_at` | Simple | D | Audit timestamps. |
| | `is_active` | Simple (boolean) | N | Needed to enable or disable an account (Admin functionality 5). |
| `Staff` | `user_id` | Key, FK → `user` | D | Shared primary key. |
| | `Role` | Simple, `Admin` \| `Support` | E | One entity for both instead of two subtypes (revision note 4). |
| | `privilege` | Simple | D | Permission level that decides what the staff member may do. |
| | `DepartmentShift` | Simple | D | Department or shift the staff member works in. |
| | `receiving_bank_label`, `receiving_bank_account`, `receiving_wallet_label`, `receiving_wallet_number` | Simple (nullable) | N | Platform receiving bank/wallet transfer details stored on the oldest active admin row (editable only by the oldest active admin, D-122). |
| | `Number Of Staff` | Derived | D→F | Removed: it describes a group, not one person, and is answered by a count query. |
| `Customer` | `user_id` | Key, FK → `user` | D | Shared primary key. |
| | `PreferredLanguage` | Simple | D | Language the interface should use. |
| | `LoyaltyPoints` | Derived | D→F | Still derived, but now defined as the sum of the points ledger, so it can never drift from the awards. |
| `TECHNICIAN` | `user_id` | Key, FK → `user` | D | Shared primary key. |
| | `skill` | Multivalued | D | Zero or more free values, not tied to a category. Becomes its own table. |
| | `qualification` | Multivalued | D | Certificates; zero or more. Becomes its own table. |
| | `YearsOfExperience` | Simple | D | Years in the profession. |
| | `IS Active` | Simple (boolean) | D | Whether the technician is currently accepting work. |
| | `FinishedJobsCount` | Derived | D | Counted from completed requests. |
| | `company_id` (`works for`) | FK → `company`, nullable | D | Null means freelance. Set only when the company accepts the technician (Company functionality 2), never by the technician alone. |
| | `pending_company_id` (`asks to join`) | FK → `company`, nullable | N | The company a technician named at sign-up, waiting for that company to accept. Accepting moves it to `company_id` and clears it; declining clears it. |
| | `AverageRating` cache | Derived, cached | N | Cached copy of the derived rating so technician search can sort on it. |
| `company` | `user_id` | Key, FK → `user` | D | Shared primary key. |
| | `company_name` | Key (candidate) | N | The business's display name, shown wherever a company appears (listings, orders, reviews, dashboards). Unique, because a technician names the company they work for at sign-up. |
| | `registration_number` | Key (candidate) | D | Commercial registration, unique. |
| | `tax_number` | Key (candidate) | D | Unique. Also receives the `TaxID` of the absorbed Supplier. |
| | `website` | Key (candidate) | D | Unique company URL. |
| | `category` | Simple | D | Field of business. |
| | `company_type` | Simple, `technician_only` \| `supplier_only` \| `both` | D→E | Supplier capability is now a value of this attribute, not a separate entity (revision note 2). |
| | `OwnerName` | Composite | D | First name + last name of the single owner; stored as text, not as a link to a user. |
| `Family` | `customer_a_id`, `customer_b_id` | Associative, recursive | D | Realises the recursive relationship; linked customers can see each other's orders and services. |
| `Manage` | `staff_id`, `user_id`, `action`, `changed_at` | Associative | D→E | `action` and `changed_at` added, so who changed what is recoverable. |
| `technician_skill` | `technician_id`, `skill` | Associative | D | Relational form of the multivalued `skill` attribute. |
| `technician_qualification` | `technician_id`, `qualification` | Associative | D | Relational form of the multivalued `qualification` attribute. |

> **Removed type.** The original design's `Supplier` subtype does not survive as a relation. Its `TaxID` candidate key moves to `company.tax_number`, and selling parts is gated by `company_type = supplier_only | both` (revision note 2).

### 3.2 Assets

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `asset` | `asset_id` | Key | N | Supertype added so household jobs use the same request model as cars. |
| | `owner_customer_id` | FK → `Customer` | N | Ownership made explicit; a composite key stops a request pointing at someone else's asset. |
| | `brand`, `model`, `description` | Simple | N | Shared descriptive fields. |
| `Vehicle` | `asset_id` | Key, FK → `asset` | N | Subtype of `asset`. |
| | `plate_number` | Key | D | Unique licence plate; the original key of `Vehicle`. |
| | `make`, `model`, `year` | Simple | D | Manufacturer, model and production year. |
| | `fuel_type` | Simple | D | Petrol, diesel, electric, … |
| | `mileage` | Simple | D | Current kilometres. |
| `household_asset` | `asset_id` | Key, FK → `asset` | N | Subtype of `asset`. |
| | `appliance_type`, `serial_number` | Simple | N | Covers household repairs, which the original design could not represent. |

### 3.3 Catalog

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `service` | `ServiceTypeID` | Key | D | Primary key. |
| | `ServiceName` | Simple | D | For example "Oil change" or "AC repair". |
| | `BasePrice` | Simple | D | Starting price shown to customers. |
| | `EstimatedDuration` | Simple | D | The service's own duration, which overrides the category default. |
| | `Category` | Composite | D→N | Presented as multivalued in the original design; each service belongs to exactly one category, so it normalises to a single `category_id` and can be grouped in the reports. |
| `category` | `category_id` | Key | N | New relation holding what `Category` used to be. |
| | `CategoryName` | Simple | D | Name of the category. |
| | `CategoryEstimatedDuration` | Simple | D→F | Now explicitly only a fallback used when a new service has no estimate of its own. |
| `Part` | `PartId` | Key | D | Primary key. |
| | `PartName` | Simple | D | Name of the part. |
| | `Specification` | Composite | D | Colour, weight, brand, model number; stored as separate columns. |
| `Supplies` | `company_id`, `part_id` | Key pair, FK | D | The M : N relation between `company` and `Part`. |
| | `UnitPrice` | Relationship attribute | D | Price this company charges for this part. |
| | `StockQty` | Relationship attribute | D | Units on hand. Only relationship attributes live here, which keeps supplying shallow (revision note 6). |
| | `reorder_level` | Simple | N | Needed by "configure reorder thresholds" (Supplier functionality 5). |
| | `is_listed` | Simple (boolean) | N | Lets a company hide a part without deleting the inventory row. |

### 3.4 Service flow

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `TECHNICIAN_SCHEDULE` | `technician_id` | Key part, FK | D | Owner of the slot. |
| | `start_time` | Partial key | D | Distinguishes slots of the same technician; shown underlined in the original design. |
| | `end_time` | Simple | D | When the slot ends. |
| | `Is_Booked` | Simple (boolean) | D→F | Removed as a stored flag. It is derived from the request that occupies the slot, and the slot holds at most one request. |
| | `is_blocked` | Simple (boolean) | N | The technician marks this time off. Distinct from booked, which stays derived: a blocked slot simply cannot be chosen. |
| `service_request` | `service_request_id` | Key | D | Primary key. |
| | `status` | Simple | D | Open, assigned, in progress, completed, cancelled. |
| | `type` | Simple | D | Posted for bids, or direct booking. |
| | `priority_level` | Simple | D | Low, normal, urgent. |
| | `Location` | Composite | D | Governorate, district, city, street; where the job happens, independent of the saved address. |
| | `created_at` | Simple | D | When it was posted. |
| | `budget` | Simple | F | Required by Customer functionality 3 but absent from the original design. |
| | `customer_id` (`RequestSender`) | FK → `Customer` | D | Who submitted the request. |
| | `asset_id` (`service_for_Vehicle`) | FK → `asset` | D→N | Replaces the vehicle-only link so household assets are allowed. |
| | `service_id` (`Type`) | FK → `service` | D | Which catalog service is requested. |
| | `slot_id` (`service_schedule`) | FK → `TECHNICIAN_SCHEDULE`, unique | F | Makes the direct-booking path explicit and one to one. |
| `request_event` | `event_id` | Key | N | Added for "track service request status and progress" (Customer functionality 6). |
| | `request_id` | FK → `service_request` | N | The request whose status changed. |
| | `status`, `happened_at`, `actor_user_id` | Simple / FK | N | The new status, its time, and who caused it. |
| `Bid` | `BidId` | Key | D | Primary key. |
| | `EstimatedTime` | Simple | D | How long the bidder says the job will take. |
| | `Status` | Simple | D | Pending, accepted, rejected; at most one accepted per request. |
| | `Type` | Simple | D | Fixed price or hourly. |
| | `ProposedPrice` | Simple | F | A bid without a price cannot be compared with another, so every bid carries one. |
| | `request_id` (`ServiceBid`) | FK → `service_request` | D | A request receives many bids; each bid is for one request. |
| | `technician_id` (`SetBid`) | FK → `TECHNICIAN` | D→N | The original design tied bids to `user`; tied to `TECHNICIAN` because companies bid only through their technicians. |

### 3.5 Orders and money

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `Order` | `order_id` | Key | D | Primary key. |
| | `order_date` | Simple | D | When the order was placed. |
| | `company_id` (`seller`) | FK → `company` | D→F | The company the order is placed with. One order comes from exactly one company, so the documented M : N `seller` collapses into this column (§5 item 27). |
| | `total_price` | Simple, maintained | D→N | The report stores it because unit prices change later. We keep it stored, recompute it from the lines by a trigger, and snapshot each line's unit price, so both concerns hold. |
| | `status` | Simple | D | Placed, shipped, delivered, cancelled. |
| | `Location` | Composite | D | Delivery address: governorate, district, city, street. |
| | `placed_by_user_id` (`places`) | FK → `user` | F | The buyer was only reachable through the payment, so an unpaid order had no known owner; now stored on the order itself. Points at the supertype because a customer or a technician may buy. |
| `order_item` | `order_id`, `PartId` | Key pair, FK | D | Order lines. The `company_id` below is pinned to the order's own company rather than forming part of the key. |
| | `qty` | Relationship attribute | D | Number of units of the part ordered. |
| | `company_id` | FK → `company`, pinned | N | Proves every line is inside the order's company. Enforced by two composite foreign keys — `(order_id, company_id)` → `orders` and `(company_id, part_id)` → `Supplies` — so no trigger is needed. |
| | `unit_price_at_order` | Simple | E | The attribute the review asked for (revision note 3); captures the price at purchase time. |
| `Transaction` | `TransactionID` | Key | D | Primary key. Stored in the `payments` table. |
| | `Amount` | Simple | D | Checked against the accepted `Bid` or the `Order` total. |
| | `Time` | Simple | D | When it was paid. |
| | `Status` | Simple | D | Pending, held in escrow, released, refunded. |
| | `PaymentMethod` | Simple | D | Card, wallet, cash. Only the method is stored, never card data. |
| | `reference_number` | Simple, nullable | N | Transfer reference number entered by the payer for bank/wallet verification before escrow is held (D-116). |
| | `PlatformFeeAmount` | Derived | D | `Amount` times the platform fee rate; computed, not stored. |
| | `service_request_id` | FK, nullable | F | A payment may settle a service, not only an order. Exactly one of this and `Order` is set. |
| | `Order` (`PayedWith`) | FK, nullable | D | The order a transaction settles. |
| | `payee_technician_id` | FK → `TECHNICIAN`, nullable | N | Escrow pays the technician the customer hired, which the report never stated. |
| | `payee_company_id` | FK → `company`, nullable | N | The company paid for an order. Exactly one payee is set: a service payment pays a technician, an order payment pays the order's company. |
| `invoice` | `invoice_id` | Key | N | Needed by "submit invoices and request payment" (Technician functionality 9). |
| | `request_id`, `technician_id`, `amount`, `status`, `submitted_at` | FK / simple | N | What was billed, by whom, for how much, and when. |

### 3.6 Reviews

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `REVIEW` | `REVIEW_id` | Key | D | Primary key. |
| | `Rating` | Simple | D | Numeric score; the source of `AverageRating`. |
| | `Comment` | Simple | D | Free text. |
| | `ReviewDate` | Simple | D | When it was written. |
| | `reviewer_id` (`writes`) | FK → `user` | D | No anonymous reviews. |
| | `Customer`, `TECHNICIAN`, `company`, `Part`, `service` | Five nullable FKs | F | The original design forced every review to be about an `Order`. Now exactly one of the five is set, so parts, services, companies and customers can all be rated. |
| | `service_request_id`, `Order` | Optional FK context | N | Links a review to the job or purchase that justified it, without requiring one. |

### 3.7 Communication

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `ChatSession` | `session_id` | Key | D | Primary key. |
| | `status` | Simple | D | Open, closed, archived. |
| | `created_at`, `updated_at` | Simple | D | When it started and was last active. |
| | `initiator_id` | FK → `user` | E | Who started the conversation (revision note 1). |
| | `receiver_id` | FK → `user` | D | The user the chat is addressed to. |
| `messages` | `message_id` | Partial key | D | Message number inside its session; unique only within one session. |
| | `is_read` | Simple (boolean) | D | Read receipt. |
| | `created_at`, `updated_at` | Simple | D | Send time and edit time. |
| | `content` | Simple | F | The message text itself, without it a message row carried no information. |
| | `sender_role` | `CHAR(1)`, `'i'` \| `'r'` | F | Without it a message had no author. Storing the role rather than a second FK keeps the row small and still identifies the sender from the session. |

### 3.8 Recognition and Royal Points

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `Badges` | `BadgeName` | Key | D | Unique badge name. |
| | `IconURL` | Key (candidate) | D | Link to the badge image; each badge has its own icon. |
| | `Criteria` | Key (candidate) | D | The rule for earning the badge; no two badges share one. |
| | `equivalent points` | Simple | D | Points the badge is worth. |
| | `category`, `metric`, `threshold` | Simple | E | Make `Criteria` machine-checkable instead of prose, so badges award themselves (revision note 7: badges are important). |
| | `prerequisite_badge_id` | FK → `Badges` | E | Allows chains: a badge that requires another one first. |
| | `tier_label` | Simple | N | Groups badges into a ladder. |
| `earns` | `user_id`, `BadgeName` | Key pair | D | The M : N award relation; a user earns a given badge once. |
| | `earned_date` | Simple | E | When it was earned. |
| | `points_awarded` | Simple | N | Snapshot of the points granted, so later rule changes never rewrite history. |
| | `source_type`, `source_id` | Simple | N | The event that triggered the award. |
| `point_rule` | `action`, `base_points`, `daily_cap`, `applies_to_role`, `is_penalty` | — | N | Kept for per-action awards, but holds no rows: points come only from badges and challenges (revision note 24), so nothing fires a rule and `points_ledger.rule_id` stays null. |
| `points_ledger` | `ledger_id`, `user_id`, `delta`, `reason`, `rule_id`, `source_type`, `source_id`, `created_at`, `expires_at` | — | N | Append-only. A balance is the sum of the rows; a correction is a new row. |
| `tier` | `tier_name`, `min_lifetime_points`, `privileges` | — | N | Bronze, Silver, Gold, Royal; a user's tier is derived and never decreases. A tier is standing only: `privileges` is left `{}`, since the benefits are rewards bought with points. |
| `challenge` | `challenge_id`, `title`, `metric`, `target_value`, `reward_points`, `starts_at`, `ends_at` | — | N | Time-bound quests. |
| `user_challenge` | `user_id`, `challenge_id`, `progress`, `joined_at`, `completed_at` | — | N | Participation and progress. |
| `reward` | `reward_id`, `name`, `point_cost`, `stock` | — | N | What points buy: a discount (revision note 24). |
| | `discount_egp`, `applies_to` | Simple | N | The reward's worth in pounds, and where it is used: `services` (taken off a customer's escrow payment for a job), `orders` (taken off a technician's parts order) or `payouts` (added to the next payment released to a company: a delivered order it sold, or a job one of its technicians finished). |
| `redemption` | `redemption_id`, `user_id`, `reward_id`, `redeemed_at`, `status` | — | N | Points spent on a reward: `pending` until used, `fulfilled` once used, `cancelled` if voided. |
| | `payment_id` | FK → `Transaction` | N | The payment the reward was used on; null until used. A payment takes at most one reward per account: the buyer's discount and the paid company's bonus can share it. |

### 3.9 Support and governance

| Entity | Attribute | Kind | Src | Notes |
|---|---|---|---|---|
| `support_ticket` | `ticket_id`, `author_user_id`, `assigned_staff_id`, `ticket_kind`, `subject`, `body`, `status`, `is_escalated`, `created_at`, `closed_at` | — | N | Support functionalities 2, 3 and 5. |
| `dispute` | `dispute_id`, `TransactionID`, `request_id`, `raised_by`, `status`, `resolution`, `resolved_at` | — | N | Admin functionality 6 and Support functionality 3. |
| `audit_log` | `log_id`, `actor_user_id`, `action`, `entity_name`, `entity_id`, `before`, `after`, `created_at` | — | N | Marked optional in the review (revision note 5); implemented as a light read-only trail. |
| `notification` | `notification_id`, `user_id`, `kind`, `payload`, `is_read`, `created_at` | — | N | Needed so bids, awards and releases are visible without a refresh. |

### 3.10 Notes on identity, typing and naming

- `user`, `Staff`, `Customer`, `TECHNICIAN` and `company` share one identifier. The subtype relations use the `user` key as both primary key and foreign key, which enforces the disjoint specialization without any extra flag.
- `TECHNICIAN_SCHEDULE` and `messages` are the only weak entities, exactly as in the original design. Neither has meaning outside its parent.
- Where a role can be filled by more than one subtype, the reference points at `user`: a buyer may be a `Customer` or a `TECHNICIAN`, so `Order.placed_by_user_id` and `Transaction.payer_id` reference `user`, while `Bid.technician_id` references `TECHNICIAN` because only technicians bid.
- Multivalued attributes became relations (`skill`, `qualification`, `Family`, `Manage`), while the composite `Category` became the `category` relation referenced by `services.category_id`. Every other composite attribute was flattened into columns.
- Reserved words: `Transaction` is stored in `payments` and `Order` in `orders`, so no identifier needs quoting. The report keeps every original name; §3.11 gives the SQL table for each relation.


### 3.11 Name map — report name to SQL table

The report keeps the original names; the code uses these table names.

| # | Name in the report | SQL table |
|---|---|---|
| 1 | `user` | `users` |
| 2 | `Staff` | `staff` |
| 3 | `Customer` | `customers` |
| 4 | `TECHNICIAN` | `technicians` |
| 5 | `company` | `companies` |
| 6 | `Family` | `family_links` |
| 7 | `Manage` | `staff_manages_user` |
| 8 | `technician_skill` | `technician_skills` |
| 9 | `technician_qualification` | `technician_qualifications` |
| 10 | `asset` | `assets` |
| 11 | `Vehicle` | `vehicles` |
| 12 | `household_asset` | `household_assets` |
| 13 | `service` | `services` |
| 14 | `category` | `categories` |
| 15 | `Part` | `parts` |
| 16 | `Supplies` | `company_parts` |
| 17 | `TECHNICIAN_SCHEDULE` | `technician_slots` |
| 18 | `service_request` | `service_requests` |
| 19 | `request_event` | `request_events` |
| 20 | `Bid` | `bids` |
| 21 | `Order` | `orders` |
| 22 | `order_item` | `order_items` |
| 23 | `Transaction` | `payments` |
| 24 | `invoice` | `invoices` |
| 25 | `REVIEW` | `reviews` |
| 26 | `ChatSession` | `chat_sessions` |
| 27 | `messages` | `messages` |
| 28 | `Badges` | `badges` |
| 29 | `earns` | `user_badges` |
| 30 | `point_rule` | `point_rules` |
| 31 | `points_ledger` | `points_ledger` |
| 32 | `tier` | `tiers` |
| 33 | `challenge` | `challenges` |
| 34 | `user_challenge` | `user_challenges` |
| 35 | `reward` | `rewards` |
| 36 | `redemption` | `redemptions` |
| 37 | `support_ticket` | `support_tickets` |
| 38 | `dispute` | `disputes` |
| 39 | `audit_log` | `audit_logs` |
| 40 | `notification` | `notifications` |

### 3.12 Column contract

§3.11 fixed the table names; this section fixes the column names, types and nullability, so the migrations can be written from this table alone. The rule is the snake_case form of the documented name, with the exceptions in §3.12.1. Money is `numeric(12,2)`, time is `timestamptz`, and every status is `text` plus a `CHECK` rather than a PostgreSQL `ENUM`, so adding a value later is an `ALTER` of a constraint instead of a type migration.

| # | Table | Columns |
|---|---|---|
| 1 | `users` | `user_id` bigint identity PK · `user_type` text NOT NULL · `email` text NOT NULL UNIQUE · `phone_number` text NOT NULL UNIQUE · `hashed_password` text NOT NULL · `first_name` text NOT NULL · `last_name` text NOT NULL · `address_governorate` text · `address_district` text · `address_city` text · `address_street` text · `bio` text · `is_verified` boolean NOT NULL DEFAULT false · `is_active` boolean NOT NULL DEFAULT true · `created_at`, `updated_at` timestamptz NOT NULL DEFAULT now() |
| 2 | `staff` | `user_id` bigint PK → users · `role` text NOT NULL · `privilege` text NOT NULL DEFAULT 'standard' · `department_shift` text · `receiving_bank_label` text · `receiving_bank_account` text · `receiving_wallet_label` text · `receiving_wallet_number` text |
| 3 | `customers` | `user_id` bigint PK → users · `preferred_language` text NOT NULL DEFAULT 'en' |
| 4 | `technicians` | `user_id` bigint PK → users · `years_of_experience` int NOT NULL DEFAULT 0 · `is_active` boolean NOT NULL DEFAULT true · `company_id` bigint NULL → companies ON DELETE SET NULL · `pending_company_id` bigint NULL → companies ON DELETE SET NULL · `rating_cache` numeric(3,2) NULL |
| 5 | `companies` | `user_id` bigint PK → users · `company_name` text NOT NULL UNIQUE · `registration_number` text NOT NULL UNIQUE · `tax_number` text NOT NULL UNIQUE · `website` text UNIQUE · `business_category` text · `company_type` text NOT NULL · `owner_first_name`, `owner_last_name` text NOT NULL |
| 6 | `technician_skills` | `technician_id` bigint → technicians · `skill` text NOT NULL · PK (`technician_id`, `skill`) |
| 7 | `technician_qualifications` | `technician_id` bigint → technicians · `qualification` text NOT NULL · PK (`technician_id`, `qualification`) |
| 8 | `family_links` | `customer_a_id`, `customer_b_id` bigint → customers · PK (`customer_a_id`, `customer_b_id`) · CHECK (`customer_a_id` < `customer_b_id`) |
| 9 | `staff_manages_user` | `staff_id` bigint → staff · `user_id` bigint → users · `action` text NOT NULL · `changed_at` timestamptz NOT NULL DEFAULT now() · PK (`staff_id`, `user_id`, `changed_at`) |
| 10 | `assets` | `asset_id` bigint identity PK · `owner_customer_id` bigint NOT NULL → customers · `brand` text · `model` text · `description` text |
| 11 | `vehicles` | `asset_id` bigint PK → assets · `plate_number` text NOT NULL UNIQUE · `make` text · `model` text · `year` int · `fuel_type` text · `mileage` int |
| 12 | `household_assets` | `asset_id` bigint PK → assets · `appliance_type` text NOT NULL · `serial_number` text UNIQUE |
| 13 | `categories` | `category_id` smallint identity PK · `name` text NOT NULL UNIQUE · `default_duration_minutes` int NOT NULL |
| 14 | `services` | `service_id` bigint identity PK · `category_id` smallint NOT NULL → categories · `name` text NOT NULL · `base_price` numeric(12,2) NOT NULL · `estimated_duration_minutes` int NULL |
| 15 | `parts` | `part_id` bigint identity PK · `name` text NOT NULL · `colour` text · `weight_grams` int · `brand` text · `model_number` text |
| 16 | `company_parts` | `company_id` bigint → companies · `part_id` bigint → parts · `unit_price` numeric(12,2) NOT NULL · `stock_qty` int NOT NULL DEFAULT 0 · `reorder_level` int NOT NULL DEFAULT 0 · `is_listed` boolean NOT NULL DEFAULT true · PK (`company_id`, `part_id`) |
| 17 | `technician_slots` | `slot_id` bigint identity PK · `technician_id` bigint NOT NULL → technicians · `start_time` timestamptz NOT NULL · `end_time` timestamptz NOT NULL · `is_blocked` boolean NOT NULL DEFAULT false · UNIQUE (`technician_id`, `start_time`) · CHECK (`end_time` > `start_time`) |
| 18 | `service_requests` | `service_request_id` bigint identity PK · `customer_id` bigint NOT NULL → customers · `asset_id` bigint NULL → assets · `service_id` bigint NOT NULL → services · `slot_id` bigint NULL UNIQUE → technician_slots · `status` text NOT NULL DEFAULT 'open' · `request_type` text NOT NULL · `priority_level` text NOT NULL DEFAULT 'normal' · `location_governorate`, `location_district`, `location_city`, `location_street` text · `budget` numeric(12,2) NULL · `created_at` timestamptz NOT NULL DEFAULT now() |
| 19 | `request_events` | `event_id` bigint identity PK · `request_id` bigint NOT NULL → service_requests ON DELETE CASCADE · `status` text NOT NULL · `happened_at` timestamptz NOT NULL DEFAULT now() · `actor_user_id` bigint NULL → users |
| 20 | `bids` | `bid_id` bigint identity PK · `request_id` bigint NOT NULL → service_requests ON DELETE CASCADE · `technician_id` bigint NOT NULL → technicians · `estimated_minutes` int NOT NULL · `status` text NOT NULL DEFAULT 'pending' · `bid_type` text NOT NULL · `proposed_price` numeric(12,2) NOT NULL |
| 21 | `orders` | `order_id` bigint identity PK · `company_id` bigint NOT NULL → companies · `placed_by_user_id` bigint NOT NULL → users · `total_price` numeric(12,2) NOT NULL DEFAULT 0 · `status` text NOT NULL DEFAULT 'placed' · `location_governorate`, `location_district`, `location_city`, `location_street` text · `order_date` timestamptz NOT NULL DEFAULT now() · UNIQUE (`order_id`, `company_id`) |
| 22 | `order_items` | `order_id` bigint → orders ON DELETE CASCADE · `part_id` bigint → parts ON DELETE RESTRICT · `company_id` bigint NOT NULL · `qty` int NOT NULL · `unit_price_at_order` numeric(12,2) NOT NULL · PK (`order_id`, `part_id`) · FK (`order_id`, `company_id`) → orders · FK (`company_id`, `part_id`) → company_parts |
| 23 | `payments` | `payment_id` bigint identity PK · `order_id` bigint NULL → orders · `service_request_id` bigint NULL → service_requests · `payer_user_id` bigint NOT NULL → users · `payee_technician_id` bigint NULL → technicians · `payee_company_id` bigint NULL → companies · `amount` numeric(12,2) NOT NULL · `method` text NOT NULL · `status` text NOT NULL · `reference_number` text NULL · `created_at` timestamptz NOT NULL DEFAULT now() |
| 24 | `invoices` | `invoice_id` bigint identity PK · `request_id` bigint NOT NULL UNIQUE → service_requests · `technician_id` bigint NOT NULL → technicians · `amount` numeric(12,2) NOT NULL · `status` text NOT NULL DEFAULT 'submitted' · `submitted_at` timestamptz NOT NULL DEFAULT now() |
| 25 | `reviews` | `review_id` bigint identity PK · `reviewer_id` bigint NOT NULL → users · `rating` smallint NOT NULL · `comment` text · `review_date` timestamptz NOT NULL DEFAULT now() · `customer_id`, `technician_id`, `company_id`, `part_id`, `service_id` bigint NULL · `service_request_id` bigint NULL → service_requests · `order_id` bigint NULL → orders |
| 26 | `chat_sessions` | `session_id` bigint identity PK · `initiator_id` bigint NOT NULL → users · `receiver_id` bigint NOT NULL → users · `status` text NOT NULL DEFAULT 'open' · `created_at`, `updated_at` timestamptz NOT NULL DEFAULT now() |
| 27 | `messages` | `session_id` bigint → chat_sessions ON DELETE CASCADE · `message_id` int NOT NULL · `sender_role` char(1) NOT NULL · `content` text NOT NULL · `is_read` boolean NOT NULL DEFAULT false · `created_at`, `updated_at` timestamptz NOT NULL DEFAULT now() · PK (`session_id`, `message_id`) |
| 28 | `badges` | `badge_id` bigint identity PK · `name` text NOT NULL UNIQUE · `icon_url` text NOT NULL UNIQUE · `criteria` text NOT NULL UNIQUE · `category` text · `metric` text · `threshold` int NULL · `points_value` int NOT NULL DEFAULT 0 · `prerequisite_badge_id` bigint NULL → badges · `tier_label` text |
| 29 | `user_badges` | `user_id` bigint → users · `badge_id` bigint → badges · `earned_date` date NOT NULL DEFAULT current_date · `points_awarded` int NOT NULL DEFAULT 0 · `source_type` text · `source_id` bigint · PK (`user_id`, `badge_id`) |
| 30 | `point_rules` | `rule_id` smallint identity PK · `action` text NOT NULL UNIQUE · `base_points` int NOT NULL · `daily_cap` int NULL · `applies_to_role` text NULL · `is_penalty` boolean NOT NULL DEFAULT false |
| 31 | `points_ledger` | `ledger_id` bigint identity PK · `user_id` bigint NOT NULL → users · `delta` int NOT NULL · `reason` text NOT NULL · `rule_id` smallint NULL → point_rules · `source_type` text · `source_id` bigint · `created_at` timestamptz NOT NULL DEFAULT now() · `expires_at` timestamptz NULL |
| 32 | `tiers` | `tier_name` text PK · `min_lifetime_points` int NOT NULL UNIQUE · `privileges` jsonb NOT NULL DEFAULT '{}' |
| 33 | `challenges` | `challenge_id` bigint identity PK · `title` text NOT NULL · `metric` text NOT NULL · `target_value` int NOT NULL · `reward_points` int NOT NULL · `starts_at`, `ends_at` timestamptz NOT NULL |
| 34 | `user_challenges` | `user_id` bigint → users · `challenge_id` bigint → challenges · `progress` int NOT NULL DEFAULT 0 · `joined_at` timestamptz NOT NULL DEFAULT now() · `completed_at` timestamptz NULL · PK (`user_id`, `challenge_id`) |
| 35 | `rewards` | `reward_id` bigint identity PK · `name` text NOT NULL · `point_cost` int NOT NULL · `discount_egp` numeric(12,2) NOT NULL · `applies_to` text NOT NULL · `stock` int NOT NULL DEFAULT 0 |
| 36 | `redemptions` | `redemption_id` bigint identity PK · `user_id` bigint NOT NULL → users · `reward_id` bigint NOT NULL → rewards · `redeemed_at` timestamptz NOT NULL DEFAULT now() · `status` text NOT NULL DEFAULT 'pending' · `payment_id` bigint NULL → payments · UNIQUE (`payment_id`, `user_id`) |
| 37 | `support_tickets` | `ticket_id` bigint identity PK · `author_user_id` bigint NOT NULL → users · `assigned_staff_id` bigint NULL → staff · `ticket_kind` text NOT NULL · `subject` text NOT NULL · `body` text NOT NULL · `status` text NOT NULL DEFAULT 'open' · `is_escalated` boolean NOT NULL DEFAULT false · `created_at` timestamptz NOT NULL DEFAULT now() · `closed_at` timestamptz NULL |
| 38 | `disputes` | `dispute_id` bigint identity PK · `payment_id` bigint NULL → payments · `request_id` bigint NULL → service_requests · `raised_by` bigint NOT NULL → users · `status` text NOT NULL DEFAULT 'open' · `resolution` text · `resolved_at` timestamptz NULL |
| 39 | `audit_logs` | `log_id` bigint identity PK · `actor_user_id` bigint NULL → users · `action` text NOT NULL · `entity_name` text NOT NULL · `entity_id` bigint NULL · `before`, `after` jsonb · `created_at` timestamptz NOT NULL DEFAULT now() |
| 40 | `notifications` | `notification_id` bigint identity PK · `user_id` bigint NOT NULL → users ON DELETE CASCADE · `kind` text NOT NULL · `payload` jsonb NOT NULL DEFAULT '{}' · `is_read` boolean NOT NULL DEFAULT false · `created_at` timestamptz NOT NULL DEFAULT now() |

**Surrogate keys.** Every relation that other relations point at with a single column owns a surrogate key: `slot_id` on `technician_slots` is the only one the documented model lacked, and it exists purely so `service_requests.slot_id` can be `UNIQUE`. The natural key `(technician_id, start_time)` remains enforced beside it.

#### 3.12.1 Renaming exceptions

| Documented | Column | Reason |
|---|---|---|
| `REVIEW_id` | `review_id` | The prefix is not repeated; the table already says `reviews`. |
| `TransactionID` | `payment_id` | The relation is stored as `payments`. |
| `PayedWith` | `order_id` | A relationship name becomes the foreign-key column it really is. |
| `BadgeName` | `name` | The natural key stays the badge's name, now `UNIQUE` beside the surrogate `badge_id`. |
| `user name` | `first_name`, `last_name` | A composite attribute is flattened. |
| `address` | `address_governorate`, `address_district`, `address_city`, `address_street` | Composite, prefixed by the role it plays. |
| `Location` | `location_governorate`, `location_district`, `location_city`, `location_street` | Same four fields, different prefix, so a job location and a saved address cannot be confused. |
| `Category` (on company) | `business_category` | Keeps it distinct from `categories`, which is the service catalog. |
| `Number Of Staff`, `Is_Booked` | — | Removed, not renamed. |
| `TECHNICIAN_SCHEDULE.start_time` | kept, plus `slot_id` surrogate | A single-column 1:1 FK needs a single-column target; the natural key stays `UNIQUE (technician_id, start_time)`. |

#### 3.12.2 Status and type domains

| Column | Allowed values |
|---|---|
| `users.user_type` | customer, technician, company, staff |
| `staff.role` | admin, support |
| `companies.company_type` | technician_only, supplier_only, both |
| `service_requests.status` | open, assigned, in_progress, completed, cancelled |
| `service_requests.request_type` | posted, direct |
| `service_requests.priority_level` | low, normal, urgent |
| `bids.status` | pending, accepted, rejected |
| `bids.bid_type` | fixed, hourly |
| `orders.status` | placed, shipped, delivered, cancelled |
| `payments.status` | pending, held, released, refunded |
| `payments.method` | card, wallet, cash |
| `invoices.status` | submitted, approved, paid, rejected |
| `chat_sessions.status` | open, closed, archived |
| `support_tickets.ticket_kind` | support, complaint |
| `support_tickets.status` | open, in_progress, resolved, closed |
| `disputes.status` | open, investigating, resolved, rejected |
| `redemptions.status` | pending, fulfilled, cancelled |
| `rewards.applies_to` | services, orders, payouts |
| `points_ledger.source_type` | user_badges, user_challenges, redemptions (the table of the row behind the entry) |
| `tiers` (rows) | Bronze 0, Silver 300, Gold 800, Royal 1500 (`min_lifetime_points`) |
| `staff_manages_user.action` | verified, unverified, deactivated, reactivated |
| `badges.category` | customer, technician, company (the account type the badge is for) |
| `badges.tier_label` | Bronze, Silver, Gold, Royal |
| `badges.metric` | first_completion, jobs_completed, reviews_written, assets_serviced, jobs_paid, lifetime_points, verified, on_time_percent, service_categories, five_star_streak, dispatch_24h_percent, active_listings, orders_fulfilled, partner_rating |
| `challenges.metric` | jobs_completed (technicians), reviews_written (everyone), orders_delivered (buyers), orders_fulfilled (companies); the metric decides who a challenge is open to |
| `messages.sender_role` | i, r |
| `notifications.kind` | bid_received, bid_accepted, booking_received, booking_accepted, booking_declined, booking_reassigned, job_completed, payment_submitted, payment_approved, payment_rejected, payment_released, order_placed, ticket_submitted, technician_left_company, technician_join_requested, badge_earned, challenge_completed, tier_changed, order_shipped, order_delivered, order_cancelled, company_request_accepted, company_request_declined, removed_from_company, dispute_opened, dispute_updated, ticket_updated, ticket_escalated (who receives each, and its `payload`: D-106, D-116, D-119, D-127, D-128, D-129, D-138) |

---

## 4. Relationships

Entity names follow §3; the SQL table for each relation is given in §3.11.

| Relationship | Entities and cardinality | Description |
|---|---|---|
| belongs to | `messages` N : 1 `ChatSession` — Identifying — Total on `messages` | Ties each message to the chat session in which it was sent. A message cannot exist outside its session. The sender is derived from `ChatSession`'s participants plus `messages.sender_role`, so no separate relationship to `user` is drawn. |
| started by | `ChatSession` N : 1 `user` — Total on `ChatSession` | The user who started the chat session. A user can start many sessions, and every session has exactly one initiator. |
| receiver | `ChatSession` N : 1 `user` — Total on `ChatSession` | The user to whom the chat session is addressed. Every session has exactly one receiver. |
| earns | `Badges` N : M `user` | Records the badges awarded to users. A badge can be earned by many users and a user can earn many badges. The award date and the granted points live on the associative entity. |
| requires | `Badges` 1 : N `Badges` | A prerequisite chain: a badge may require another badge first, which allows staged achievements. |
| Manage | `user` N : M `Staff` | Records which staff members administer which user accounts. A staff member can manage many users and a user can be handled by several staff members. |
| Family (recursive) | `Customer` M : N `Customer` | Links customers who belong to the same family. Linked customers can see each other's orders and services. |
| owns | `asset` N : 1 `Customer` — Total on `asset` | Connects an asset to the customer who owns it. A customer can own many assets, and every asset must have an owner. Enforced with a composite key so a request can never point at someone else's asset. |
| is a | `Vehicle` 1 : 1 `asset`, `household_asset` 1 : 1 `asset` — Total | A vehicle and a household asset both extend an asset row with their own attributes. Disjoint: an asset is one or the other. |
| supplies | `company` M : N `Part` — Attributes: `unit_price`, `stock_qty` | Represents a company's inventory. For each part it supplies, the company records the unit price and the stock quantity. The relationship is shallow: no additional entity is introduced between company and part. |
| works for (technician) | `TECHNICIAN` N : 1 `company` | Connects a technician to the company that employs them. A company has many technicians, while a technician has at most one company or is freelance. |
| asks to join | `TECHNICIAN` N : 1 `company` | A technician's request to work for a company, made at sign-up. A technician has at most one pending request; the company accepts it (it becomes "works for") or declines it. Only a company with `company_type` `technician_only` or `both` can receive one. |
| schedule | `TECHNICIAN` 1 : N `TECHNICIAN_SCHEDULE` — Identifying | Gives each technician a set of availability slots. A slot is identified by its technician and its start time. |
| books | `TECHNICIAN_SCHEDULE` 1 : 1 `service_request` | A booked slot belongs to exactly one service request and a request occupies exactly one slot. The booked state is derived from the presence of that request and is never stored as an editable flag. |
| RequestSender | `Customer` 1 : N `service_request` — Total on `service_request` | The customer who submits a service request. A customer can submit many requests, and every request has a sender. |
| service_for_asset | `service_request` N : 1 `asset` | Identifies the optional asset a request is for (`asset_id` is nullable, §3.12 row 18). An asset can have many requests over time. |
| classified as | `service` N : 1 `category` — Total on `service` | Each service belongs to exactly one category, which groups the catalog and the reports (D-108). |
| RequestsService | `service_request` N : 1 `service` — Total on `service_request` | Gives the kind of service requested, chosen from the catalog. Every request has a service, and a service can be requested many times. |
| SetBid | `TECHNICIAN` 1 : N `Bid` — Total on `Bid` | The technician who places a bid. A technician can place many bids, and each bid is placed by one technician. Companies compete through their technicians, not by bidding themselves. |
| ServiceBid | `service_request` 1 : N `Bid` — Total on `Bid` | Connects each bid to the request it is made on. A request can receive many bids, of which at most one may be in the accepted state. |
| produces | `service_request` 1 : N `request_event` — Total on `request_event` | Every status change of a request is recorded, which gives the customer a progress history. |
| caused by | `request_event` N : 1 `user` | The account whose action changed the request's status; empty when the system changed it (D-108). |
| invoices | `service_request` 1 : 1 `invoice` — Total on `invoice` | A technician submits one invoice for the request they completed (`invoices.request_id` is unique, §3.12 row 24; D-108). |
| submitted by | `invoice` N : 1 `TECHNICIAN` — Total on `invoice` | The technician who submitted the invoice and is paid by it (D-108). |
| writes | `user` 1 : N `REVIEW` — Total on `REVIEW` | The author of a review. A user can write many reviews, and every review has an author. |
| rates (customer) | `Customer` 1 : N `REVIEW` | A review may target a customer, typically written by a technician after a job. |
| rates (technician) | `TECHNICIAN` 1 : N `REVIEW` | A review may target a technician, written by the customer after completion. |
| rates (company) | `company` 1 : N `REVIEW` | A review may target a company, covering the business as a whole. |
| rates (part) | `Part` 1 : N `REVIEW` | A review may target a part, written by a buyer after delivery. |
| rates (service) | `service` 1 : N `REVIEW` | A review may target a service type, independent of the technician who performed it. A review names exactly one of these five subjects. |
| context | `REVIEW` N : 1 `service_request`, `REVIEW` N : 1 `Order` | An optional link from a review to the request or order that justified it. Kept optional because service-level and part-level reviews can exist without one. |
| Pays | `user` 1 : N `Transaction` — Total on `Transaction` | The account that funds a payment: a customer paying for a service, or a customer or technician paying for parts. Points to the supertype for the same reason as `places`, since more than one subtype can pay. A user can make many payments, and each payment is funded by one user. |
| settles | `Transaction` 1 : 1 `service_request` **or** 1 : 1 `Order` | A payment settles exactly one service request or one order, never both and never neither. For a service request the destination is the technician the customer hired; for an order it is the selling company. |
| releases to (company) | `Transaction` N : 1 `company` | The escrow payee of an order payment is the order's company; a payment has exactly one payee (D-108). |
| releases to | `Transaction` N : 1 `TECHNICIAN` | The escrow payee of a service payment is the hired technician. Released money is recorded as a status transition on the payment, not as a second row. |
| places | `user` 1 : N `Order` — Total on `Order` | The account that placed the order. It points to the **supertype** rather than to a subtype, because either a customer or a technician buys parts, while company and staff accounts never do; that restriction is enforced by the database, not left to the interface. A user can place many orders, and every order has exactly one placer. |
| seller | `company` 1 : N `Order` — Total on `Order` | The company that fulfils the order. An order is placed with exactly one company; a customer buying from two companies places two orders. |
| order_item | `Order` M : N `Part` — Attributes: `quantity`, `unit_price_at_order` | Lists the parts in an order. Every line belongs to the order's company, pinned by `order_item.company_id`, so an order can never pull stock from a second seller. |
| from inventory | `order_item` N : 1 `Supplies` | Ties an order line to the exact inventory listing that was sold, so stock, price, and company are consistent. Because the order already names one company, the composite key makes the two agree by construction. |
| awarded by | `point_rule` 1 : N `points_ledger` | Optional: an entry may name a rule. None does, because points come from badges and challenges; every entry names its source row (`source_type`, `source_id`), which keeps each award auditable and idempotent. |
| holds points | `user` 1 : N `points_ledger` — Total on `points_ledger` | A user's balance is the sum of their ledger entries. The ledger is append-only; corrections are new rows, never edits. |
| reaches tier | `user` N : 1 `tier` | A user's tier is derived from lifetime points and only moves upward. |
| joins | `user` N : M `challenge` | Records which users joined which challenges, with progress and completion dates. |
| redeems | `user` N : M `reward` | Records points spent on rewards, with the date and status of each redemption. |
| used on | `redemption` N : 1 `Transaction` | A used reward names the payment it was used on (optional/partial on `redemption`); a payment takes at most one per account (the buyer's discount, the paid company's bonus). |
| raises | `user` 1 : N `support_ticket` — Total on `support_ticket` | A user can raise many tickets; each ticket has one author and at most one assigned staff member. |
| handles | `Staff` 1 : N `support_ticket` | Support staff take ownership of tickets and can escalate them to an administrator. |
| disputes | `Transaction` 1 : N `dispute`, `service_request` 1 : N `dispute` | A dispute concerns a payment, the job behind it, or both, and carries its status and resolution. |
| raised by | `dispute` N : 1 `user` — Total on `dispute` | The account that opened the dispute (D-108). |
| records | `user` 1 : N `audit_log` | A sensitive action is attributed to the user who performed it (`audit_logs.actor_user_id -> users`, §3.12 row 39). |
| notifies | `user` 1 : N `notification` — Total on `notification` | A user receives notifications produced by bids, awards, releases, and tier changes. |

Cardinality rules enforced beyond those of the original design:

- A slot can be booked by at most one request, and a request can hold at most one slot.
- A request can have at most one accepted bid; accepting a second bid is rejected.
- An order's total is the sum of its lines and is maintained by the database, not by the application.
- An order can only be placed by a customer or a technician account, and the payment that settles it must be funded by that same account.
- A payment's amount must equal the accepted bid for a service request, or the order total for an order.
- A review names exactly one subject out of the five.
- A user earns a given badge once, and a given point award is never recorded twice for the same source event.

---

## 5. Assumptions and Restrictions

The following assumptions and restrictions were made in designing the schema:

1. Cards are not stored in the system.
2. Each payment records only its payment method, plus its escrow status: funded, held, released, or refunded.
3. A user has one saved address (governorate, district, city, street). Each service request and each order has its own location, so a user can request service or delivery at different places.
4. Family members can share the same address, because each user stores their own address values.
5. Each company has an inventory, held through the Supplies relationship: the stock quantity and unit price of each part it lists. These two values are the only attributes of the relationship, which keeps supplying shallow.
6. A technician works for at most one company, or works freelance with no company. Supplier capability is not a separate membership: it belongs to the company account itself.
7. Each company has one owner, recorded as a first and last name.
8. A company is one of three types: technician only, supplier only, or both.
9. Customers linked through the Family relationship can see each other's orders and services.
10. Every user has a unique phone number and a unique email.
11. A technician may have skills, qualifications, both, or neither.
12. A technician's skills are free values and are not tied to a category.
13. A part can exist in the database without being in any company's inventory.
14. The platform has four account types: Customer, Technician, Company, and Staff. Supplier, Admin, and Support are roles expressed inside those four types, not further account types.
15. Availability slots and service requests relate one to one. A slot is either free or tied to a single request, and the booked state is derived from that link rather than stored.
16. A review targets exactly one of five subjects — customer, technician, company, part, or service — and carries the author plus an optional request or order context.
17. The amount charged is not stored on the request. It lives in the payment record, so the escrow lifecycle is visible in one place, and the amount is checked against the accepted bid or the order total.
18. An order's total is a stored copy of the sum of its lines, kept correct by a trigger and by a unit-price snapshot on every line, so it can never drift from the lines that make it up.
19. Points are recorded in an append-only ledger. A balance is the sum of its entries, a tier is derived from lifetime points (the sum of positive entries) and never decreases, and each badge is awarded at most once per user. Spending points lowers the balance but not the tier.
20. Badge thresholds and points, challenge targets and rewards, and reward prices are stored as data, so awards and rewards can be tuned without changing application logic. Points come only from badges and challenges.
21. Audit logging is optional in the requirements, so it is implemented as a light read-only trail of sensitive actions rather than a full versioning system.
22. Administrator and support accounts are the same entity. Distinguishing them is a matter of the role attribute and the privileges attached to it.
23. The first administrator account is created by the system during setup. All later administrator accounts are created by an existing administrator. No password is written into source code; every password is hashed before it is stored.
24. An order is always placed by a customer or a technician. Companies sell through the seller relationship and staff do not buy, so the buyer is recorded against `user` and the permitted account types are enforced by the database.
25. One address format is used everywhere: governorate, district, city, street. A job location and a delivery location use the same fields as the saved address, which also makes grouping by governorate possible in the reports.
26. Duration is not duplicated. A service carries its own estimated duration; the category duration is only a default used when a new service is created without a specific estimate.
27. An order is fulfilled by exactly one company. A cart containing parts from several companies is checked out as one order per company, so no order ever spans sellers and each order settles with a single payment.
28. A reward is a fixed discount in pounds on one service payment or one parts order. The payment's `amount` stays the full accepted bid or order total, so item 17 and T2 still hold and the payee is paid in full; the buyer pays `amount` less the discount and the platform covers the difference. If the payment is refunded, the redemption returns to `pending` and can be used again. A company's reward (`payouts`) is a bonus instead: when a payment to the company is released (a delivered order it sold, or a completed job by a technician it employs), its oldest pending bonus is used on that payment and the platform pays the company `amount` plus the bonus.

---

## 6. Revision Notes

This revision folds the review feedback and the implementation decisions into the original design.

| # | Change | Where applied |
|---|---|---|
| 1 | Chat sessions record **who started the session** | §3.7 `ChatSession.initiator_id`, §4 "started by", "receiver" |
| 2 | **Fewer user types** | §2 intro and table; §3.1 `Supplier` absorbed into `company`; §5 item 14 |
| 3 | **Order item needs an attribute** | §3.5 `order_item.unit_price_at_order`, §4 "order_item" |
| 4 | **Admin and Support are one entity** | §2.5, §2.6, §3.1 `Staff.Role`, §5 item 22 |
| 5 | **Audit logs are optional** | §3.9 `audit_log`, §5 item 21 |
| 6 | **Supplying relationship is shallow** | §3.3 `Supplies` (`UnitPrice`, `StockQty` only), §4 "supplies", §5 item 5 |
| 7 | **Badges are important** | §3.8 `Badges` (metric, threshold, prerequisite), `earns`, `points_ledger`, `tier`, `challenge`; §1 closing paragraph; §5 items 19–20 |
| 8 | Message sender made explicit | §3.7 `messages.sender_role`, §4 "sent in" |
| 9 | Slot and request are strictly one to one | §3.4 unique `slot_id`, `Is_Booked` derived; §4 "books"; §5 item 15 |
| 10 | Reviews support five subjects | §3.6 five nullable FKs, §4 five "rates" relationships, §5 item 16 |
| 11 | Payment moved into escrow | §3.5 `Transaction.service_request_id` and `payee_technician_id`, §4 "settles", "releases to", §5 items 2 and 17 |
| 12 | Assets generalised beyond vehicles | §3.2 `asset`, `Vehicle`, `household_asset`, §4 "is a" |
| 13 | Order total maintained from its lines | §3.5 `Order.total_price`, §4 closing rules, §5 item 18 |
| 14 | **Buyer of an order made explicit** | §3.5 `Order.placed_by_user_id`, §4 "places", §5 item 24 |
| 15 | Governorate added to the saved address | §3.1 `user.address`, §5 items 3 and 25 |
| 16 | Service and category durations disambiguated | §3.3 `service` and `category`, §5 item 26 |
| 17 | Unclear relationship names corrected | §4 `Type` renamed to `RequestsService`, `PayedWith` replaced by `settles` |
| 18 | Missing attributes restored: bid price, request budget, message text and sender, address governorate | §3 rows tagged **F** |
| 19 | Every attribute now states where it came from | §3 legend and all attribute tables |
| 20 | Names kept exactly as in the original design; renames live in the code | §3.10 |
| 21 | **One order, one company** | §3.5 `Order.company_id` and `payee_company_id`, §4 "seller" and "order_item", §5 item 27 |
| 22 | **Companies have a name** | §3.1 `company.company_name`, §3.12 row 5, §7.1 C06 |
| 23 | **A technician asks to join a company; the company accepts** | §3.1 `TECHNICIAN.pending_company_id`, §3.12 row 4, §4 "asks to join" |
| 24 | **Points come from badges and buy discounts** | §1; §2.1; §3.8 `point_rule`, `tier`, `reward.discount_egp`/`applies_to`, `redemption.payment_id`; §3.12 rows 35–36; §3.12.2; §4 "awarded by", "used on"; §5 items 19, 20, 28; §7.1 C31–C32 (company payout bonuses: D-076) |

This document contains no drawing; every entity, relationship and cardinality is stated in the tables above.

---

## 7. Constraints, Deletes and Indexes

§5 states the rules in prose. This section names them, so the migration can implement exactly this list and a reviewer can point at a name instead of a sentence. It is the checklist for `016_constraints.sql`.

### 7.1 Declarative constraints

| ID | Table | Kind | Rule |
|---|---|---|---|
| C01 | `users` | UNIQUE | `email` and `phone_number` are each unique; no shared logins. |
| C02 | `users` | CHECK | `user_type` in the four documented account types. |
| C03 | `users` | CHECK | `char_length(hashed_password) >= 20` — the column accepts a bcrypt hash, never a raw password. |
| C04 | `staff` | CHECK | `role` in (`admin`, `support`). |
| C05 | `companies` | CHECK | `company_type` in (`technician_only`, `supplier_only`, `both`). |
| C06 | `companies` | UNIQUE | `company_name`, `registration_number`, `tax_number` and `website` are each unique. |
| C07 | `technician_slots` | CHECK | `end_time > start_time`. |
| C08 | `technician_slots` | UNIQUE | `(technician_id, start_time)` — the documented partial key. |
| C09 | `technician_slots` | EXCLUDE | `gist (technician_id WITH =, tstzrange(start_time, end_time) WITH &&)` — two slots of the same technician cannot overlap. |
| C10 | `service_requests` | UNIQUE | `slot_id` — this single constraint is what makes the slot-to-request link 1:1 and lets `Is_Booked` stay derived. |
| C11 | `service_requests` | CHECK | `status`, `request_type` and `priority_level` restricted to the domains in §3.12.2. |
| C12 | `bids` | CHECK | `proposed_price > 0` and `estimated_minutes > 0`. |
| C13 | `bids` | UNIQUE (partial) | `(request_id) WHERE status = 'accepted'` — at most one winner per request; no trigger needed. |
| C14 | `orders` | UNIQUE | `(order_id, company_id)` — the target of the `order_items` composite foreign key. |
| C15 | `orders` | CHECK | `total_price >= 0`. |
| C16 | `order_items` | PK + FK | PK `(order_id, part_id)`; FK `(order_id, company_id)` → `orders (order_id, company_id)`; FK `(company_id, part_id)` → `company_parts`. Together they stop a line from naming another company's part. |
| C17 | `order_items` | CHECK | `qty > 0` and `unit_price_at_order >= 0`. |
| C18 | `payments` | CHECK | `num_nonnulls(order_id, service_request_id) = 1` — a payment settles one order or one request, never both. |
| C19 | `payments` | CHECK | `(payee_technician_id IS NOT NULL) = (service_request_id IS NOT NULL)` and `(payee_company_id IS NOT NULL) = (order_id IS NOT NULL)` — the payee always matches the subject. |
| C20 | `payments` | CHECK | `amount > 0`; `method` in (`card`, `wallet`, `cash`). |
| C21 | `reviews` | CHECK | `num_nonnulls(customer_id, technician_id, company_id, part_id, service_id) = 1` — exactly one subject. |
| C22 | `reviews` | CHECK | `rating BETWEEN 1 AND 5`. |
| C23 | `messages` | PK + CHECK | PK `(session_id, message_id)`; `sender_role IN ('i', 'r')`; `content <> ''`. |
| C24 | `chat_sessions` | CHECK | `initiator_id <> receiver_id`. |
| C25 | `invoices` | UNIQUE | `request_id` — one invoice per completed job. |
| C26 | `badges` | UNIQUE | `name`, `icon_url` and `criteria` are each unique, as the documented candidate keys require. |
| C27 | `user_badges` | PK | `(user_id, badge_id)` — a badge is awarded to a user at most once. |
| C28 | `family_links` | CHECK | `customer_a_id < customer_b_id`, so the same pair cannot be stored twice in either order. |
| C29 | `disputes` | CHECK | `num_nonnulls(payment_id, request_id) >= 1` — a dispute concerns money, a job, or both. |
| C30 | `points_ledger` | RULE | Append-only: `UPDATE` and `DELETE` are revoked from the application role, and T7 rejects them even for the owner. |
| C31 | `rewards` | CHECK | `point_cost > 0`, `discount_egp > 0`, `stock >= 0`; `applies_to` in (`services`, `orders`, `payouts`). |
| C32 | `redemptions` | UNIQUE + CHECK | `(payment_id, user_id)` unique (one reward per account per payment); `(payment_id IS NOT NULL) = (status = 'fulfilled')`. |

Each constraint is named `ck_<table>_<rule>`, `uq_<table>_<columns>` or `fk_<table>_<target>` so an error message identifies the rule that rejected the row.

### 7.2 Triggers

| ID | Trigger | Fires on | Rule |
|---|---|---|---|
| T1 | `trg_order_total` | `order_items` after insert, update, delete | Recomputes `orders.total_price` as `sum(qty * unit_price_at_order)` for the affected order. |
| T2 | `trg_payment_amount` | `payments` before insert, update | For a service payment, `amount` must equal the accepted bid; for an order payment, it must equal `orders.total_price`. |
| T3 | `trg_order_buyer` | `orders` before insert, update | The row behind `placed_by_user_id` must have `user_type` of `customer` or `technician`; company and staff accounts cannot buy. |
| T4 | `trg_review_author` | `reviews` before insert | `reviewer_id` must not be the subject row — a user cannot rate themselves. A `CHECK` cannot read another table, so this is a trigger. |
| T5 | `trg_message_sender` | `messages` before insert | The participant named by `sender_role` must be the session's initiator or receiver. |
| T6 | `trg_message_number` | `messages` before insert | Assigns `message_id` as the next value for the session, which keeps the per-session sequence race-free inside a transaction. |
| T7 | `trg_ledger_append_only` | `points_ledger` before update, delete | Raises an exception. Corrections are new rows; history is never rewritten. |

T1, T2 and T3 protect values the application would otherwise be trusted to compute. T4 and T5 exist because a `CHECK` cannot read another table. T7 is what makes "append-only" true rather than a convention.

### 7.3 Delete and update matrix

Deletes are decided per relation rather than by one global rule. `ON UPDATE CASCADE` is set on every foreign key: surrogate keys do not change, so the clause costs nothing and a rename then propagates instead of failing.

| Child | Parent | On delete | Why |
|---|---|---|---|
| Every transactional table (`service_requests`, `orders`, `payments`, `reviews`, `bids`, `invoices`) | `users` | RESTRICT | Accounts are disabled with `is_active`, never deleted, so history and reports stay intact. |
| `notifications.user_id` | `users` | CASCADE | A notification has no meaning without its recipient. |
| `technicians.company_id` | `companies` | SET NULL | A technician whose company disappears becomes freelance, which the model already allows. |
| `technician_skills`, `technician_qualifications`, `technician_slots` | `technicians` | CASCADE | Pure child rows; they belong to the technician and nothing else references them. |
| `vehicles`, `household_assets` | `assets` | CASCADE | Subtype rows share the parent's key. |
| `assets` | `customers` | RESTRICT | An asset is referenced by finished jobs and their reports. |
| `services.category_id` | `categories` | RESTRICT | A category in use cannot vanish from under its services. |
| `order_items.order_id` | `orders` | CASCADE | Lines belong to their order. |
| `order_items.part_id` | `parts` | RESTRICT | Sales history outlives a catalog deletion. |
| `payments` | `orders`, `service_requests` | RESTRICT | Money is never deleted as a side effect. |
| `bids.request_id`, `request_events.request_id` | `service_requests` | CASCADE | Bids and status events are children of the request. |
| `reviews.service_request_id`, `reviews.order_id` | `service_requests`, `orders` | SET NULL | A review survives the loss of its optional context; the subject is separate. |
| `chat_sessions.initiator_id`, `receiver_id` | `users` | RESTRICT | A conversation is evidence of contact. |
| `messages.session_id` | `chat_sessions` | CASCADE | Messages belong to their session. |
| `points_ledger.user_id` | `users` | RESTRICT | The ledger is the source of every balance and tier. |
| `redemptions.payment_id` | `payments` | RESTRICT | Money is never deleted; a used reward stays tied to its payment. |
| `audit_logs.actor_user_id` | `users` | SET NULL | The log survives even if the actor row is replaced during a reset. |

The practical result: no delete can remove a user who has ever placed an order, completed a job or earned a point. The only cascade paths are pure child rows, which is exactly where a cascade is safe.

### 7.4 Indexes

PostgreSQL indexes primary keys and unique constraints by itself and nothing else, so every foreign key below is indexed explicitly. Without these, the report views in `019_views_reports.sql` degrade to sequential scans as soon as the seed grows.

| Index | Serves |
|---|---|
| `bids (technician_id, status)` | Bid lists and the technician dashboard. |
| `service_requests (customer_id, status)` | Customer job list; also the base of two reports. |
| `service_requests (status, created_at)` | Managerial reports filter by status and month. |
| `orders (company_id, status)`, `orders (placed_by_user_id)` | Company order queue and buyer history. |
| `order_items (part_id)` | Parts-sold report and stock reconciliation. |
| `payments (order_id)`, `payments (service_request_id)`, `payments (payer_user_id, status)` | Escrow lookups, by subject and by payer. |
| `reviews (technician_id)`, `reviews (company_id)` | Rating averages and the review feed. |
| `notifications (user_id, is_read)` | Unread badge in the header. |
| `points_ledger (user_id, created_at)` | Balance and ledger page. |
| `technician_slots (start_time)` | Availability search across technicians. |
| GIN trigram: `technician_skills.skill`, `technician_qualifications.qualification` | Near-spelling skill and qualification search, so `skell` still finds `skill (electrical)` and partial certificate searches stay fast (D-114). |
| GIN trigram: `services.name`, `parts.name` | Catalog search with the same tolerance. |
| `payments (status, created_at)` | Revenue-by-month report. |

### 7.5 Required extensions

| Extension | Needed by |
|---|---|
| `pg_trgm` | The four GIN trigram indexes in §7.4. |
| `btree_gist` | The slot-overlap `EXCLUDE` constraint, C09. |

Both ship with PostgreSQL 16 and are enabled by a single `CREATE EXTENSION IF NOT EXISTS` in `001_extensions.sql`. If the grader runs on a server where extensions are restricted, C09 is the only rule lost and the slot overlap falls back to an application check.

