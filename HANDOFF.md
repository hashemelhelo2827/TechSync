# HANDOFF — TechSync (as of D-110, 2026-12-18)

## 1. Goal
TechSync is a PostgreSQL + Express + React maintenance marketplace. The frontend and the server are both complete:
the server serves every endpoint of `PLAN.md` §4 with the fake API's shapes and messages, and the client was checked
against it end to end. What remains is review and merging, and the items that need the maintainer (§3).

## 2. State
- **Frontend**: every page in all four areas (Customer, Technician, Company, Staff). 119/119 tests pass
  (`npx vitest run`), `npx oxlint src` is clean, `SEED_VERSION = 12`.
- **Server**:
  - Hashem's lane is on `main`. Youssef's lane was built by Moaz (D-091–D-097).
  - Every CONTRACT section is **Confirmed**, and both graded peer suites exist (D-098, D-103).
  - Notifications (D-106) close Q-014: migration `021`, `/me/notifications`, and a bell in the header.
  - `npm test` is green: check 15/15, `db:test` 3 files, server 152/152; the client has 125/125.
- **End to end** (`e2e/`, D-102), against the running server on the demo seed:
  - `npm run e2e`: the money spine passes, clicked through the client;
  - `npm run e2e:walk`: 99 pages, 0 problems;
  - `npm run e2e:parity`: 212 steps, 0 differences.
- **Pull requests**: one stack, each PR based on the one before it, all with Hashem as reviewer. Merge in this order:

  | PR | Branch | What |
  |---|---|---|
  | #15 | `docs/restore-decisions-d080-d090` | restore DECISIONS rows D-080–D-090 |
  | #16 | `feat/company-api` | company endpoints (D-091) |
  | #17 | `feat/db-report-views` | the eleven report views, `/reports` (D-092) |
  | #18 | `fix/award-points-streak` | migration `020`, the `sp_award_points` fix (D-093) |
  | #19 | `feat/gamification-api` | points, badges, leaderboard, challenges, rewards (D-094) |
  | #20 | `feat/chat-api` | chats (D-095) |
  | #21 | `feat/staff-api` | staff, support, rule builder (D-096) |
  | #22 | `feat/demo-seed` | demo seed (D-097) |
  | #23 | `feat/tests-routes-hashem` | peer suite for Hashem's routes (D-098) |
  | #24 | `feat/tests-client-mostafa-pages` | client peer suite for Mostafa's pages (D-099) |
  | #25 | `docs/hand-in-status` | hand-in docs (D-100) |
  | #26 | `fix/server-messages-match-contract` | the fake API's messages in Hashem's endpoints (D-101) |
  | #27 | `feat/e2e-money-spine` | `e2e/` (D-102) |
  | #28 | `feat/tests-routes-youssef` | peer suite for Youssef's routes, and a reports fix (D-103) |
  | #29 | `docs/notifications-question` | Q-014 (D-104) |
  | #30 | `docs/hand-in-final` | README, WORKLOAD, this file (D-105) |
  | #31 | `feat/notifications` | notifications, closing Q-014 (D-106) |
  | #32 | `docs/id-txt` | the university IDs in `ID.txt` (D-107) |
  | the last | `docs/schema-report` | `npm run schema:pdf`: the schema report and ER diagram PDFs; five §4 relationships (D-108); the diagrams as draw.io files (D-109), the ER overview untangled (D-110) |

  When a PR is squash-merged and its branch deleted, GitHub retargets the next PR to `main`. Until then, that PR's
  diff can also show the commits already merged. The changes are identical, so the merge is still clean.
- **Not committed**: the untracked reference media (`Reference/`, `*.mp4`, `Professional Task.jpg`,
  `Vertical flexboxes 3.jpeg`) stay out of git on purpose.

## 3. Remaining tasks
1. Hashem reviews and merges the stack. Agents never merge or touch `main`.
   - #28 (`routes.youssef.test.js`) is the suite §10.3 gives to Hashem. Moaz wrote it, so the review is Hashem's
     peer check of it.
2. Still blocked on the maintainer (D-090): the Q-001 diff. `ID.txt` is filled in (D-107), and `npm run schema:pdf`
   writes the schema report and ER diagram PDFs to `TechSync_Schema/` for the hand-in (D-108). Its diagrams are the `.drawio` files in
   `docs/schema/diagrams/`: tidy them in VS Code's Draw.io extension, then rerun `schema:pdf` (D-109).

## 4. Key context
- **Run it**:
  - `npm run db:reset` loads the migrations and both seed halves. It needs `DEMO_PASSWORD` in `.env`.
  - `npm run dev` starts the API.
  - `npm --prefix client run dev` starts the client. Add `VITE_API_MOCKS=off VITE_API_URL=http://localhost:4000` to use
    the server instead of the fake API.
  - Demo accounts are in `README.md`, and all use `DEMO_PASSWORD`.
  - The e2e scripts need both servers running. `E2E_APP_URL` and `E2E_API_URL` point them elsewhere, and `BROWSER`
    sets the browser path.
- **Rules (AGENTS.md, plus memory)**:
  - Never invent a table, column, status or endpoint name: cite report §3.12 or §3.12.2, and PLAN §4.
  - DECISIONS.md is append-only. **The next row is D-111; the next question is Q-015.**
  - Branches are `feat/` `fix/` `docs/` `chore/` `refactor/` only. The pre-push hook enforces this once
    `git config core.hooksPath .githooks` is set in the clone.
  - No Co-Authored-By or "Generated with" lines in commits.
  - Invoke the `frontend-design:frontend-design` skill before UI work.
  - A migration that has run on `main` is never edited. Corrections take the next number, as `020` did.
- **Server patterns**:
  - SQL lives only in `server/src/services/`, and every write runs inside `withTransaction`.
  - Rules and messages are copied from the matching `client/src/mocks/handlers/*.js`, and parity checks it.
  - `validate(schema, message)` takes the endpoint's top-level message (D-101).
- **Test gotchas**:
  - `resetDatabase` truncates the account tables only. A suite that changes rewards, badges, challenges or tiers
    empties them itself.
  - Server test files must run one at a time (`--test-concurrency=1`, as `npm run server:test` does).
  - Sign-ups in `helpers.js` use the password `correct-horse-1`.
  - The e2e spine and parity add rows to the dev database. `npm run db:reset` restores the demo.
- **Frontend patterns, frames, handler order and rejected designs**: see `handout.md`, and D-065 and D-074.

## 5. Files to read first
- `AGENTS.md`, `PLAN.md` §4 and §10, the last rows of `DECISIONS.md` (D-091 to D-106) and its Open questions
- `docs/api/CONTRACT.md`, `docs/backend/ARCHITECTURE.md` §1 (the live endpoint table)
- `db/seed/demo.mjs`, `server/src/routes/index.js`, `e2e/money-spine.mjs`
