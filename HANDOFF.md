# HANDOFF — TechSync frontend (as of D-078, 2026-12-12)

## 1. Goal
Build the full TechSync React frontend (Customer, Technician, Company, Staff areas) against an MSW fake API, following `PLAN.md`, the schema report and `docs/api/CONTRACT.md`. Moaz owns both frontend lanes, and the scope is **frontend only**: the fake API stands in for the server.

## 2. State
- **Merged**: D-072 to D-077 ("FrontEnd completed") are on `main` as PR #4, squash-merged (`646266b`). **Pushed, not merged**: D-078 (customers order parts) on branch `feat/customer-parts`, one commit on top of `main`; open a PR into `main` and squash-merge it (AGENTS.md: agents don't merge). The remote `feat/moaz` holds old pre-squash history and can be deleted. The untracked reference media (`Reference/`, `*.mp4`, `Professional Task.jpg`, `Vertical flexboxes 3.jpeg`) stay out of git on purpose.
- **Not committed**: nothing.
- **Tests and lint**: 109/109 tests pass (`npx vitest run`), and `npx oxlint src` is clean. `SEED_VERSION = 12`.
- **Built**: every sidebar page in all four areas. Settings for Company and Staff is D-073.
  - **Messages** in all four areas (D-072): `pages/shared/Messages.jsx`, `mocks/handlers/chats.js`, `components/domain/MessageLink.jsx`, CONTRACT "Chats".
  - **Customer and Technician**: everything, including Points and badges, the leaderboard and challenges (D-068, D-069).
  - **Rewards** (D-075): points come only from badges and challenges and are spent on discounts (`mocks/rewards.js`, `GET /rewards`, `POST /rewards/:id/redeem`), used at customer Checkout and in the parts cart (`redemption_id`). Customers order parts too, from the shared `pages/shared/Parts.jsx` (D-078). Companies buy payout bonuses, added to their next released payment (D-076).
  - **Company**: everything.
  - **Staff** (`/staff`): Overview, Tickets, Service requests, Disputes, Payments, Users, Staff accounts, Reports and Points rules (rewards, badges, challenges; D-070, D-075, `pages/staff/RuleBuilder.jsx`).
- **Backend handoff**: `docs/api/BACKEND_HANDOFF.md` (D-071) lists everything the server must match. **Update it whenever an endpoint, a server rule or a sample value changes.**

## 3. Remaining tasks
1. ~~Messages~~: done (D-072); Close and Archive added with `PATCH /chats/:id` (Q-012, D-075).
2. ~~Settings for Company and Staff~~: done (D-073). `PUT /me` now serves staff too; companies edit details on their profile.
2a. ~~Badge points buy rewards~~: done (D-075); companies' payout bonuses are D-076.
3. **For each item**:
   - a handler, a CONTRACT section and a PLAN §4 note if needed;
   - a DECISIONS row (**next is D-088**);
   - tests;
   - screenshots in light, dark and at 390px;
   - an update to the status table in `handout.md` (§10) and to `BACKEND_HANDOFF.md`.
4. **Waiting on Hashem, not blocking**:
   - Q-005 (who reviews the frontend PRs): Moaz said not to address it. Q-004 and Q-008–Q-013 are closed (D-075);
   - how the server reports new badges and challenge payouts (`BACKEND_HANDOFF.md` §3.2 item 5).
5. Commit or push **only when Moaz says so**: on `feat/moaz`, never `main`.

## 4. Key context
- **Run the app**: `cd TechSync/client && npm install && npm run dev`, then open http://localhost:5173 (it opens on the sign-up page, D-077). Demo sign-in buttons are on `/login` ("Sign in as staff", and so on).
- **Rules (AGENTS.md, plus memory)**:
  - Never invent table, column, status or endpoint names; cite report §3.12 / §3.12.2 and PLAN §4.
  - DECISIONS.md is append-only: corrections go in its "Superseded" table, and earlier rows are never edited.
  - No Co-Authored-By or "Generated with" lines in commits.
  - Invoke the `frontend-design:frontend-design` skill before UI work.
- **Routing**: `nav.js` drives the sidebar. `App.jsx` holds `PAGES` (sidebar pages) and `SUBPAGES` (child pages). Staff is one area with the internal key `admin` and the path `/staff` (D-059).
- **Patterns to copy**:
  - **Forms**: `pages/staff/Admins.jsx` and `RuleBuilder.jsx` (react-hook-form + zod; server `error.fields` mapped with `setError`; `useWatch` rather than `watch` to keep lint clean).
  - **List and detail**: `pages/staff/Tickets.jsx` (`?ticket=` selection).
  - **Handlers**: `mocks/handlers/staff.js` (`staffMe` guard) and `staffPoints.js`.
- **Frames**: the host gets `className={frame.kind}` and `<FrameArt kind/>` as its first child.
  - Kinds: track (tables), conveyor, toolbox (forms), clipboard (requests and tickets), bolt (steps), caliper, rack (charts), bin, tower (time).
  - Outlines are black in light mode and white in dark mode (D-065).
- **Handler order**: in `mocks/handlers/index.js`, more specific routes go first (`*/challenges` would also match `/staff/challenges`). `/chats` is last; nothing else matches it.
- **Gotchas**:
  - Rules inside `@layer components` lose to Tailwind utilities, so put the utility on the element.
  - Give page grids `grid-cols-1` and items `min-w-0`, or content overflows at 390px.
  - Bump `SEED_VERSION` whenever seed data changes.
  - `GlyphField` keeps its glyphs between updates and only moves those that overlap content (D-076); don't go back to re-scattering on every change.
  - Tests that create users need unused emails and phones.
  - The full test run sometimes times out (5 s) in `reports.test.jsx` or `ruleBuilder.test.jsx` under load; rerun those files on their own before treating it as a break.
- **Rejected by Moaz, do not retry**: hazard-tape borders, the light-mode drop-shadow halo, brown in dark mode, warning dots inside shapes, the hard hat's side clips (D-074).
- **Hashem approves any change** as long as every document it touches is updated in the same change (AGENTS.md §3).
- **Screenshots**: the helper `shot.mjs` lives in a session scratchpad and may be gone. If so, rebuild it: headless Edge over CDP, sign in with the demo button on `/login`, wait until the path leaves `/login`, then click the visible sidebar link (at 390px it sits in the Menu dialog, so use `history.pushState` plus a `popstate` event). In Git Bash, set `MSYS_NO_PATHCONV=1`, or an argument such as `/technician/messages` turns into `C:/Program Files/Git/technician/messages`. Close the browser with CDP `Browser.close`; killing the launcher leaves headless Edge processes behind.

## 5. Files to read first
- `TechSync/AGENTS.md`, `TechSync/handout.md` (the frontend guide)
- `TechSync/PLAN.md` §4 (endpoint table) and §5
- `TechSync/DECISIONS.md` (last rows, D-064 to D-071, and Open questions)
- `TechSync/docs/api/CONTRACT.md` and `TechSync/docs/api/BACKEND_HANDOFF.md`
- `TechSync/client/src/components/layout/nav.js`, `client/src/App.jsx`
- `TechSync/docs/schema/TechSync_Schema_Functionality_Report.md` §3.12 (the chat tables) and §2 (the Settings functionalities)
