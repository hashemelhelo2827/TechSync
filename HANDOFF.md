# HANDOFF — TechSync frontend (as of D-071, 2026-12-12)

## 1. Goal
Build the full TechSync React frontend (Customer, Technician, Company, Staff areas) against an MSW fake API, following `PLAN.md`, the schema report and `docs/api/CONTRACT.md`; Moaz owns both frontend lanes.

## 2. Completed
- **All areas built except the leftovers in §3**: Customer, Technician and Company pages are done; the Staff area (`/staff`, one merged admin+support account, D-059) has Overview, Tickets, Disputes, Users, Staff accounts and Reports.
- **Staff pages (D-063)**, registered in `client/src/App.jsx` under `PAGES.admin` (`''`, `tickets`, `disputes`, `users`, `admins`, `reports`):
  - `pages/staff/Overview.jsx`: hero (`RoleArt area="admin"`), a "Newest open tickets" clipboard, and a **cogstack** of 4 `Tier` divs (`data-tier`).
  - `pages/staff/Tickets.jsx`: clipboard queue (filters Open/Mine/Escalated/Done/All), `?ticket=` selection, `TicketDetail` in a track frame (Take it, Start, Resolve, Close ticket, Escalate).
  - `pages/staff/Disputes.jsx`: one `DisputeBolt` per dispute; `steps(d)` builds the timeline; the resolution textarea with Resolve/Reject/Start investigating.
  - `pages/staff/Users.jsx`: table plus `Account` in a caliper `is-deep` frame; `?type=` and `?user=`; Verify/Disable (hidden for your own account).
  - `pages/staff/Admins.jsx`: staff table plus an `AddAdmin` form in a tower frame (`adminSchema`, server field errors mapped with `setError`).
  - `pages/staff/Reports.jsx` (D-060): 8 managerial + 3 detailed reports, a task-list cover, `?report=`.
- **Shared helpers**: `lib/staff.js` (`displayName`, `TYPE_LABEL`, `undecided`, `unfinished`); `lib/validation/staff.js` (`adminSchema`).
- **Fake API**: `mocks/handlers/staff.js` covers `GET/PATCH /staff/users`, `GET /support/users/:id`, `POST /staff/admins`, `GET/PATCH /staff/disputes`, `GET/PATCH /support/tickets`. `mocks/handlers/reports.js` serves `/reports*`. `mocks/seed.js` (`SEED_VERSION = 7`) adds `support()` (7 tickets, 2 `staff_manages_user` rows) and `pointsAndDisputes()`.
- **Frames**: `components/ui/FrameArt.jsx` has the new `cogstack` kind (cogs sized from `data-tier` children, no teeth at joints); `frame.js` and `styles/index.css` (`.frame-cogstack`) are updated.
- **`components/ui/Field.jsx`**: inputs use `bg-card` (was `bg-transparent`).
- **Tests**: `src/test/staff.test.jsx` (6) and `reports.test.jsx` (5); 78/78 pass, and oxlint is clean.
- **Docs**: DECISIONS D-058…D-063 and Q-008/Q-009 added; Q-004 partly closed; CONTRACT.md has "Reports" and "Staff" sections; PLAN §4 note added; `handout.md` status is "as of D-063".

## 3. In Progress / Remaining Tasks
1. ~~Staff: **Service requests** page~~ done in D-064 (`pages/staff/Requests.jsx`, `GET /support/requests`; staff may read `GET /requests/:id`).
2. ~~Staff: **Payments** page~~ done in D-066 (`pages/staff/Payments.jsx`, `GET /staff/payments`).
3. ~~Staff: **Points rules** page~~ done in D-070 (`pages/staff/RuleBuilder.jsx`, `mocks/handlers/staffPoints.js`; point rules are read + update only). The backend team's guide is `docs/api/BACKEND_HANDOFF.md` (D-071): update it whenever an endpoint, rule or sample value changes.
4. Messages (all areas: `/chats*`) and Settings for Staff and Company. Points and badges, the leaderboard and challenges are done for customer, technician and company (D-068, D-069; `pages/shared/{Points,Leaderboard,Challenges}.jsx`).
5. For each item: add a handler, CONTRACT section and PLAN §4 note if needed, a DECISIONS row (D-072+), tests, screenshots (light, dark, 390px), and update the handout status row.
6. Commit or push only when Moaz explicitly says so (branch `feat/moaz`, 3 local commits ahead; D-058…D-063 work is uncommitted).

## 4. Key Context & Decisions
- **Run the app**: `cd TechSync/client && npm install && npm run dev`, then open http://localhost:5173. Tests: `npx vitest run`. Lint: `npx oxlint src`.
- **Rules (AGENTS.md)**:
  - Never invent table, column, status or endpoint names; cite the schema report §3.12 / §3.12.2 and PLAN §4.
  - DECISIONS.md is append-only, one row per change; superseded items go in the "Superseded" table.
  - Never commit to main. No Co-Authored-By or "Generated with" lines.
  - Always invoke the `frontend-design:frontend-design` skill before UI work.
- **Staff is one area**: internal key `admin`, path `/staff`, label "Staff"; `areaOf` returns `'admin'` for any staff user; no `/support` area and no audit log (D-059). Seed staff: Nour Hassan (user 1). Demo button text: "Sign in as staff".
- **Frames**:
  - The host gets `className={frame.kind}` and `<FrameArt kind tint/>` as its first child.
  - Kinds: track, conveyor, toolbox, clipboard, bolt, caliper, rack, bin, tower, cogstack.
  - `.is-deep` adds a darker shade layer (used on profiles).
  - Dark mode turns brass outlines to `#8fb4f0` (D-058). The user dislikes brown in dark mode and prefers blue gradients.
- **Rejected by the user, do not retry**:
  - hazard-tape borders (D-061, reverted in D-062);
  - the light-mode drop-shadow halo (removed in D-059).
- **CSS layer gotcha**: rules inside `@layer components` in `styles/index.css` lose to Tailwind utilities whatever their specificity. Put the needed utility on the element instead.
- **Mobile overflow gotcha**: give page grids `grid-cols-1` (and list items `min-w-0`), or content overflows at 390px.
- **`displayName`**: a technician row carries their employer's `company_name`; use `company_name` only when `user_type === 'company'`.
- **Seed gotchas**: phone `012 3456 7890` belongs to user 4; tests that create users need unused emails and phones. Bump `SEED_VERSION` whenever seed data changes.
- **Screenshots**:
  - Script: `C:\Users\Moaz Amr\AppData\Local\Temp\claude\s\911416970789\scratchpad\shot.mjs`.
  - Usage: `node shot.mjs <navpath> <out.png> <width> <theme> staff`, with `export MSYS_NO_PATHCONV=1` first.
  - Env options: `JS=` runs code after load (e.g. to click a row); `CLIP=x,y,w,h` zooms.
  - It navigates by clicking the sidebar link, so query strings don't work.
  - The first load sometimes fails while Vite reloads; just rerun.
- **Open questions**: Q-008 (sample tier thresholds and ledger values), Q-009 (`staff_manages_user.action` values verified/unverified/deactivated/reactivated) are waiting on Hashem.

## 5. Files to Read First
- `TechSync/AGENTS.md`
- `TechSync/PLAN.md` §4 (the endpoint table, ~line 128) and §5 (points rules)
- `TechSync/DECISIONS.md` (the last rows, D-059…D-063)
- `TechSync/client/src/components/layout/nav.js` (the staff nav entries still to build)
- `TechSync/client/src/mocks/handlers/staff.js` and `TechSync/client/src/pages/staff/Tickets.jsx` (the pattern to copy)
- `TechSync/docs/schema/TechSync_Schema_Functionality_Report.md` §3.12 and §3.12.2 (`payments`, `service_requests`, `point_rules`, `badges`, `challenges`)
