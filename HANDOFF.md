# HANDOFF — TechSync (as of D-100, 2026-12-18)

## 1. Goal
TechSync is a PostgreSQL + Express + React maintenance marketplace. The frontend is complete against an MSW fake API,
and the server now serves every endpoint of `PLAN.md` §4 with the fake API's shapes and messages. What remains is
review, merging and the hand-in items that need the maintainer (§3).

## 2. State
- **Frontend**: every page in all four areas (Customer, Technician, Company, Staff), built against the fake API
  (`client/src/mocks/`). 119/119 tests pass (`npx vitest run`), `npx oxlint src` is clean, `SEED_VERSION = 12`.
- **Server**:
  - Hashem's lane (auth, account, job loop, technician, parts and orders) is on `main`.
  - Youssef's lane was built by Moaz (D-091 onwards): company, reports and the `019` views, points, chats, staff and
    support, and the demo seed. Every CONTRACT section is **Confirmed**.
  - `npm test` is green: check 15/15, `db:test` 3 files, server 135/135.
- **Branches**: one stack, each branch based on the previous one, so the DECISIONS rows never conflict. Only the first
  is pushed (PR #15). Open the rest as pull requests in this order, each with the previous branch as its base, reviewer
  Hashem:
  1. `docs/restore-decisions-d080-d090` (PR #15)
  2. `feat/company-api`
  3. `feat/db-report-views`
  4. `fix/award-points-streak`
  5. `feat/gamification-api`
  6. `feat/chat-api`
  7. `feat/staff-api`
  8. `feat/demo-seed`
  9. `test/routes-hashem`
  10. `test/client-mostafa-pages`
  11. `docs/hand-in-status` (this file, README, WORKLOAD; D-100)
- **Parity**: a script sends the same requests to the fake API and to the server and compares the answers (it is not
  in the repository). With the demo seed loaded, 195 steps differ in 10 places:
  - seven are wording in Hashem's endpoints, where the server's message differs from the mock's, for example
    `PUT /me` "Please correct the highlighted fields." against "Some details need fixing.";
  - three are expected: the stock message carries each side's own run tag; `earned_now` (the server grants a badge
    when it is earned, so a later read reports none); and staff chats, because the script signs in as a different
    admin on each side.
- **Not committed**: the untracked reference media (`Reference/`, `*.mp4`, `Professional Task.jpg`,
  `Vertical flexboxes 3.jpeg`) stay out of git on purpose.

## 3. Remaining tasks
1. Push the stack and open its pull requests, but **only when Moaz says so**. Agents never merge or touch `main`.
2. Decide the seven wording differences in Hashem's endpoints: change the server's messages or the mock's. Either
   way, CONTRACT says which one is right.
3. Notifications: `PLAN.md` §10.2 lists them for Youssef's lane, but §4 names no endpoint and CONTRACT has no section.
   This needs a maintainer decision before any code.
4. Hashem's peer suite for Youssef's lane, `server/test/routes.youssef.test.js` (§10.3 row 4a).
5. Mostafa's end-to-end suite (`e2e/`, §10.3), and a walk through the client against the server
   (`VITE_API_MOCKS=off`, `VITE_API_URL=http://localhost:4000` in `client/.env.local`) with the demo seed loaded.
6. Still blocked on the maintainer (D-090): the Q-001 diff, the university IDs in `ID.txt`, and the schema PDF/ERD.

## 4. Key context
- **Run it**: `npm run db:reset` (migrations, then both seed halves; needs `DEMO_PASSWORD` in `.env`), `npm run dev`
  in `server/`, `npm run dev` in `client/`. Demo accounts are listed in `README.md`; all use `DEMO_PASSWORD`.
- **Rules (AGENTS.md, plus memory)**:
  - Never invent a table, column, status or endpoint name: cite report §3.12 or §3.12.2, and PLAN §4.
  - DECISIONS.md is append-only. **The next row is D-101.**
  - No Co-Authored-By or "Generated with" lines in commits.
  - Invoke the `frontend-design:frontend-design` skill before UI work.
  - A migration that has run on `main` is never edited. Corrections take the next number, as `020` did.
- **Server patterns**: SQL lives only in `server/src/services/`. A write runs inside `withTransaction`. Rules and
  messages are copied from the matching `client/src/mocks/handlers/*.js`. A service's tests go in
  `server/test/<area>.test.js`.
- **Test gotchas**:
  - `resetDatabase` truncates the account tables only. A suite that changes rewards, badges, challenges or tiers
    empties them itself (`staff.test.js`, `reports.test.js`).
  - Server test files run one at a time (`--test-concurrency=1`).
  - Sign-ups in `helpers.js` use the password `correct-horse-1`.
- **Frontend patterns, frames, handler order and rejected designs**: see `handout.md`, and D-065 and D-074.

## 5. Files to read first
- `AGENTS.md`, `PLAN.md` §4 and §10, the last rows of `DECISIONS.md` (D-091 to D-099)
- `docs/api/CONTRACT.md`, `docs/backend/ARCHITECTURE.md` §1 (the live endpoint table)
- `db/seed/demo.mjs` (how the demo is loaded), `server/src/routes/index.js`
