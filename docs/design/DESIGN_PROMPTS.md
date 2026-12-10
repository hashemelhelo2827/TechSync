# TechSync — UI art direction prompts (Nano Banana)

Copy-paste prompts for generating the web UI design. One image per prompt, run
in order. Image 1 decides the palette; **paste its three hex codes into every
later prompt**, because the model does not remember between calls.

Design rules behind the prompts (grid, spacing, type scale, contrast) are the
same rules the frontend pair implements, so nothing here is decoration: it is
the visual contract for `client/src/`.

---

## 1. How to use this file

1. Run **IMAGE 1** alone. Check the ratio bar is 60 / 30 / 10 and that exactly
   three hues appear. Re-run if not — every later image inherits the mistake.
2. Fill in the **palette record** (section 10) with the hex codes.
3. Replace `#____` in images 2–7 with those hex codes.
4. Judge layout, hierarchy, spacing and colour ratio. Text will be garbled; that
   is expected and not a rejection reason.
5. Only draw 6–7 screens. The page inventory (section 9) exists so the design
   stays consistent with every screen we must build, not so they all get drawn.

---

## 2. Brand facts to keep constant

| Item | Value |
|---|---|
| Product | TechSync, a maintenance-services marketplace for Egypt |
| Core loop | customer posts a job → technicians bid → one bid accepted → escrow payment → technician completes → payment released → review |
| Also sells | spare parts through companies (inventory, purchase orders, delivery) |
| Loyalty | Royal Points, badges, tiers (Bronze / Silver / Gold / Royal), challenges, leaderboard |
| Account types | exactly four: Customer, Technician, Company, Staff (admin / support) |
| Language | English UI, Egyptian content — Cairo, Giza, Alexandria, EGP |
| Feel | precise, trustworthy, industrial-clean; workshop instrumentation, not a playful startup |
| Density | data-dense screens, calm surfaces, one strong accent |

---

## 3. IMAGE 1 — design system sheet

```text
You are a senior product designer art-directing a web application UI. Draw ONE high-fidelity image.

PRODUCT: "TechSync" — a maintenance-services marketplace for Egypt. Customers post repair jobs for cars or household appliances; verified technicians bid with a price and duration; the customer accepts one bid, pays into escrow, the technician completes the job, the customer releases payment and reviews. Companies sell spare parts, manage inventory and group technicians. Staff (admin + support) run users, money, disputes and analytics. Loyalty system: Royal Points, badges, tiers, challenges, leaderboard.

USERS: exactly four account types — Customer, Technician, Company, Staff (admin / support). English UI, Egyptian content ("Split AC not cooling — Zamalek", "Ahmed Mostafa · 4.8 ★ · 6 yrs", "EGP 850", Cairo / Giza / Alexandria).

FEEL: precise, trustworthy, industrial-clean — workshop instrumentation, not a playful startup. Calm surfaces, dense data, one strong accent.

COLOR — YOU CHOOSE THE PALETTE, subject to these hard rules:
1. Exactly THREE colors. Not two, not four. Print their hex codes.
2. They are NOT equal in weight. Assign a 60 / 30 / 10 ratio and draw a ratio bar: 60% dominant neutral surface, 30% secondary structural color (navigation, headers, table headers), 10% accent.
3. The accent is used ONLY for primary actions, active navigation, focus rings and one data highlight. Never as a background wash.
4. No fourth hue. Greys must be tints/shades of one of the three chosen colors.
5. No gradient that introduces a new hue. No rainbow icons. No multi-color charts — charts may use the three colors only.
6. Text is high contrast: dark ink on light surface, or light ink on dark surface. Minimum 4.5:1, no grey-on-grey.
7. Success / warning / error reuse the same three hues plus an icon and a word — never color alone.

UI RULES, all visible on the sheet:
- 12-column grid, 1240px content width, 24px gutters, 8pt spacing scale (8 / 16 / 24 / 32 / 48). Nothing arbitrary.
- One type family, exactly 5 sizes: 32 display, 22 section, 16 body, 13 label, 11 micro. Tight headings, 1.5 body leading.
- One card radius (10px), one hairline border, ONE shadow level on the whole sheet.
- Buttons: one solid primary, one outline secondary, one text-only destructive, one disabled. 40px height, 44px hit area.
- Input states: default, focus (accent ring), filled, error (icon + message), disabled.
- Table: hairline rows, numbers right-aligned, status pills with icon + word.
- Sidebar item states: default, hover, active (accent indicator bar), with icon.
- One sample bar chart and one line chart, three colors max, micro axis labels.
- Draw the spacing ruler and the type scale beside the components.

DRAW THIS SHEET, in order: palette swatches with hex and the 60/30/10 bar · type scale · buttons · input states · status pills · card · table row · sidebar item · chart sample · spacing ruler. Label every block.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame, no perspective, no browser chrome, no drop shadows stacked, no glassmorphism, no neon, no purple-blue AI gradients, no stock photos, no 3D blobs. Crisp edges, generous whitespace, blueprints of a real design system.
```

---

## 4. IMAGE 2 — customer: technician search

```text
Same TechSync design system as above. Use palette 60/30/10: A #____ (60%), B #____ (30%), C #____ (10%). Same 10px radius, same type scale, same sidebar.

SCREEN: Customer → "Find a technician". Left sidebar 240px (Overview, My requests, Find technician [active], Orders, Payments, Messages, Account).
Top bar: search field, notification bell, avatar.
Page header: "Find a technician" + count "248 available".
Filter row: skill (Multi-split AC, refrigerator, car engine, electrical), governorate (Cairo, Giza, Alexandria), minimum rating, "available this week" toggle — as compact outlined chips, one active in accent.
Body: 12 results in a 3-column grid of technician cards. Each card: photo circle, full name, trade ("Split AC · Refrigerator"), star rating + review count, "6 yrs experience", company badge if any, price-from "EGP 350", next free slot "Tomorrow 10:00", and one small primary button "View & book".
One card hovered, showing a thin accent border. Right side: a sticky compare tray, empty state "Select up to 3 to compare".
Realistic Egyptian names. No lorem ipsum.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 5. IMAGE 3 — customer: request detail (the money path)

```text
Same TechSync design system. Palette A #____ 60%, B #____ 30%, C #____ 10%.

SCREEN: Customer → "Request #1042 — Split AC not cooling". Two-column layout inside the shell: main 8 columns, right rail 4.
Main column: status timeline as a vertical stepper — Posted → 5 bids received → Bid accepted → Paid into escrow → In progress → Completed → Reviewed; the current step is accent, past steps neutral, future steps muted.
Under it: job card with asset "Toyota Corolla 2019 · 88,000 km" or "LG Split AC · 1.5 ton", location "Zamalek, Cairo", budget "EGP 800", priority pill "Normal", and a bid list.
Bid list: 4 rows — technician avatar, name, rating, "3 h estimated", "EGP 850", bid status pill (pending / accepted / rejected), one primary "Accept" button only on the top recommended bid; other rows outline buttons. The accepted bid row is visually locked with a lock icon and "Escrow held — EGP 850".
Right rail: payment card — "In escrow EGP 850", method "Visa ···· 4412", small line "Released when you approve the job", primary button "Release payment" (disabled until completed), text link "Raise a dispute".
Include a compact "messages about this job" strip at the bottom with 2 bubbles.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 6. IMAGE 4 — technician: dashboard and bids

```text
Same TechSync design system. Palette A #____ 60%, B #____ 30%, C #____ 10%.

SCREEN: Technician → "Dashboard". Sidebar: Overview, Open requests [active], My jobs, Availability, Parts catalog, Orders, Stats, Badges, Account.
Top row: four stat cards — "Jobs this month 18", "Earnings EGP 14,250", "Acceptance rate 82%", "Rating 4.8 ★", each with a tiny sparkline in the three colors.
Second row: "Availability this week" — a compact week grid of time slots, available = neutral, blocked = dark, booked = accent with a lock icon; button "Add slot".
Main block: "Open requests near you" table — request title, customer, governorate, budget, posted time, distance, and an inline bid action. Two rows expanded into a bid form: price field, estimated hours, note, primary "Send bid EGP 850" and outline "Decline".
Right rail: "My active jobs" three compact cards with progress bars and status pills, plus a gamification strip — "Royal Points 1,240 · Gold tier" with a small ring.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 7. IMAGE 5 — company: inventory and purchase orders

```text
Same TechSync design system. Palette A #____ 60%, B #____ 30%, C #____ 10%.

SCREEN: Company → "Inventory". Sidebar: Overview, Inventory [active], Orders, Sales, Technicians, Reviews, Account.
Header: "Inventory · 42 parts listed" with tabs "All / Low stock / Delisted" and one primary "Add part".
Table: photo thumb, part name ("Split AC capacitor 35µF"), brand, model number, unit price EGP, stock, reorder level, status pill ("In stock" neutral, "Low stock" accent, "Out of stock" dark), row actions as text links.
Three rows have an amber-tinted warning strip because stock is under reorder level; an accent "Reorder" button sits in the row.
Above the table: two stat cards — "Open orders 7", "Revenue this month EGP 46,300" with a small bar chart.
Below: "Recent purchase orders" compact list — order number, buyer, parts count, total, status pill, fulfilled/delivered toggle.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 8. IMAGE 6 — admin: reports and money monitor

```text
Same TechSync design system. Palette A #____ 60%, B #____ 30%, C #____ 10%.

SCREEN: Staff (admin) → "Reports". Sidebar: Overview, Users, Reports [active], Payments, Disputes, Rules, Audit, Account.
Header: "Reports" + date range picker chip "This month" + export text link.
Tabs: 8 managerial tabs and 3 detailed tabs, horizontally, one active in accent with an underline — Revenue, Jobs, Ratings, Bids, Users, Escrow, Points, Tiers, Order lines, Service jobs, Points ledger.
Content: one large bar chart "Revenue by month" with min / max / avg callouts, one line chart "Jobs completed", one data table "Top technicians by rating" with rank, name, jobs, avg rating, a tiny inline bar.
Right rail: "Escrow" card — held / released / refunded sums with a segmented bar in three tones, and "Disputes open 3" with a text link.
Everything monochrome except the accent used once on the selected tab and once on the chart series.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 9. IMAGE 7 — shared: profile, gamification and chat

```text
Same TechSync design system. Palette A #____ 60%, B #____ 30%, C #____ 10%.

SCREEN: any role → "Profile" — split into two visuals in one frame.
LEFT: profile with avatar, name, role pill, verified badge, stats row. Below: "Royal Points 1,240" as a large number with a circular progress ring toward "Gold 2,000", tier ladder Bronze / Silver / Gold / Royal where the current tier is accent and the rest muted. Badge shelf: 4 earned badges in filled tiles, 3 locked badges in outline with a lock and a thin prerequisite arrow, and a "3 of 8" counter.
RIGHT: chat panel — header with technician name and "online" dot, message bubbles (incoming on surface B tint, outgoing on accent tint), a message with an attached invoice card "Invoice EGP 850 · submitted", message composer with attachment icon and send button in accent.
Under both: a 4-row leaderboard strip — rank, name, role, points, with the current user's row outlined in accent.

FORMAT: 1440×1024, flat vector UI, straight-on, no device frame.
```

---

## 10. Page inventory — the scope the design must stay consistent with

| Area | Screens |
|---|---|
| Access | Login · Register (4-role picker) · Change password · Settings |
| Customer (10) | Search technicians · Technician profile · New request · My requests · Request detail · Checkout · Write review · My orders · Payments · Settings |
| Technician (12) | Dashboard · Profile + skills/certificates · Availability · Open requests · My jobs · Job detail · Submit invoice · Parts catalog · My orders · Stats · Badges · Settings |
| Company (8 + 5) | Dashboard · Company profile · Inventory · Orders · Sales analytics · My technicians · Reviews · Settings |
| Admin (8) | Dashboard · Users · Admins · Payments monitor · Disputes · Reports (8 managerial + 3 detailed) · Audit log · Rule builder + Badges admin + Challenges |
| Support (8) | Tickets · Ticket detail · Requests monitor · User lookup · Reports (read-only) |
| Shared | Chat · Leaderboard · Challenges · Rewards · Profile (points and badges) · Notifications · 404 |

About 55 screens. Images 2–7 cover seven of them; the rest must reuse the same
palette, spacing, components and sidebar behaviour.

---

## 11. Palette record — fill in after image 1

| Slot | Role | Ratio | Hex | Where it appears |
|---|---|---|---|---|
| A | dominant surface | 60% | `#______` | page background, cards, tables |
| B | structural | 30% | `#______` | sidebar, headers, table head, muted fills |
| C | accent | 10% | `#______` | primary button, active nav, focus ring, one chart series |

Derived, not extra colours: tints and shades of A, B and C only.

Tailwind handoff — ask the model, or derive, a 50→900 scale for each slot so the
frontend pair can drop it into `client/src/styles/` as tokens instead of
hardcoding hex values:

| Token | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 |
|---|---|---|---|---|---|---|---|---|---|---|
| `brand-a` | | | | | | | | | | |
| `brand-b` | | | | | | | | | | |
| `brand-c` | | | | | | | | | | |

---

## 12. Reject on sight

- more than three hues, or a gradient that introduces a fourth
- colour blocks of equal area — the ratio must read as 60 / 30 / 10
- the accent used as a section background or as body text
- two different shadow styles on one screen, or more than one radius
- status expressed by colour alone, without an icon and a word
- glassmorphism, neon, purple-blue AI gradients, 3D blobs, stock photos of smiling people
- lorem ipsum instead of Egyptian names, governorates and EGP prices
- a marketing landing page when a working dashboard was asked for
