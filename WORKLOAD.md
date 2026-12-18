# Workload — who did what

Evidence is pull requests and commits (the repository is the record; this file
is an index into it, not a claim beyond it). Lanes are `PLAN.md` §10.1–§10.2:
each backend lane is reviewed by its peer, and each peer writes the graded
test script for the other lane (§10.3).

## Backend

### Hashem (`hashemelhelo2827`) — database foundation + money path

| PR | Branch | What |
|---|---|---|
| [#6](https://github.com/hashemelhelo2827/TechSync/pull/6) | `docs/backend-plan-consistency` (`40cfd62`) | Align `PLAN.md` §3.3/§6 reports and audit surface with D-059/D-075 (D-079) |
| [#7](https://github.com/hashemelhelo2827/TechSync/pull/7) | `feat/server-scaffold` (`d230910`) | Express scaffold, pool, `db/scripts/`, `docs/backend/ARCHITECTURE.md` (D-080), auth + `/me` endpoints, migrations `001`–`004` (D-081) |
| [#8](https://github.com/hashemelhelo2827/TechSync/pull/8) | `feat/db-core-schema-a` (`b5799ef`) | Migrations `005`–`009` (§3.12 rows 8–17, C07–C09/C28); D-082 FK delete rules, D-083 lane additions, D-084 test split |
| [#9](https://github.com/hashemelhelo2827/TechSync/pull/9) | `feat/db-core-schema-b` (`fe3da96`) | Migrations `010`–`016` (§3.12 rows 18–40, C10–C32) — all 40 relations; D-085 FK delete rules |
| [#10](https://github.com/hashemelhelo2827/TechSync/pull/10) | `feat/db-procedures` (`52a0bf8`) | `017` all nine `sp_*` + `018` T1–T7; auth rewired onto the procedures; D-086 |
| [#11](https://github.com/hashemelhelo2827/TechSync/pull/11) | `feat/db-reference-seed` (`4cdd67f`) | Reference seed + two-phase `seed.js` runner contract for the demo seed; D-087 |
| [#12](https://github.com/hashemelhelo2827/TechSync/pull/12) | `feat/money-path-api` (`be03401`, `04ca0dc`) | CORS (`CLIENT_ORIGIN`, D-088) + money-path endpoints: catalog, search, requests, bid accept, escrow, reviews, history |
| [#13](https://github.com/hashemelhelo2827/TechSync/pull/13) | `feat/technician-api` (`ad57832`) | Technician lane: slots, profile, open/bids, bookings, jobs, invoice, parts, orders, stats; D-089 |
| W8 PR | `feat/w8-hand-in` | This hand-in: `README.md`, `WORKLOAD.md`, `ID.txt`, demo dry-run on a fresh `db:reset`, `ARCHITECTURE.md` final pass; D-090 |

Test evidence: `npm test` green at every step (check 15/15; `db:test` 2 files;
server 66/66 at lane completion: 26 account/health + 2 CORS + 24 money-path +
14 technician), pasted into each PR body. The graded peer suites are
Youssef's to write (§10.3 rows 4b + `db/tests/`).

Still blocked for Hashem (needs the maintainer, not code): Q-001 diff (the
originally submitted design report is not in the repository) and regenerating the `TechSync_Schema/` PDF/ERD deliverables
(no such folder in this checkout; never committed in any case) — D-090. The
university IDs in `ID.txt` were in the schema report after all, and are filled
in (D-107).

### Youssef (`Youssef9151`) — everything off the money path + report views

Peer reviewer for every PR above, and owner of (§10.2–§10.4):

- migration `019` — the 11 report views (`PLAN.md` §3.3);
- the demo seed `db/seed/demo.mjs` (contract ready in PR #11 / `ARCHITECTURE.md` §10);
- server: company, staff, support, chat, gamification, reports, notifications;
- `db/tests/` ownership (schema/procedures/views suites) and the graded API
  suite for Hashem's routes, `server/test/routes.hashem.test.js` (§10.3 row 4b);
- W8: seed backup (pg_dump), view checks.

Status: Youssef did not start this lane in the repository. **Moaz built it**
(with Claude Code as an assistant), in stacked pull requests based on one another,
each reviewed by Hashem:

| Branch | Commit | What |
|---|---|---|
| `docs/restore-decisions-d080-d090` | `c51a4ae` | PR #15: restores DECISIONS rows D-080–D-090 lost in a merge |
| `feat/company-api` ([#16](https://github.com/hashemelhelo2827/TechSync/pull/16)) | `e2bb053` | Company endpoints (D-091) |
| `feat/db-report-views` ([#17](https://github.com/hashemelhelo2827/TechSync/pull/17)) | `4bd9bd1` | Migration `019`, the eleven report views, `/reports` (D-092) |
| `fix/award-points-streak` ([#18](https://github.com/hashemelhelo2827/TechSync/pull/18)) | `536d665` | Migration `020`: a bug in `sp_award_points`'s five-star streak loop, found by the points tests (D-093) |
| `feat/gamification-api` ([#19](https://github.com/hashemelhelo2827/TechSync/pull/19)) | `29ce67b` | Points, badges, leaderboard, challenges, rewards (D-094) |
| `feat/chat-api` ([#20](https://github.com/hashemelhelo2827/TechSync/pull/20)) | `969b83f` | Chats (D-095) |
| `feat/staff-api` ([#21](https://github.com/hashemelhelo2827/TechSync/pull/21)) | `71e06b1` | Staff, support and the points rule builder (D-096) |
| `feat/demo-seed` ([#22](https://github.com/hashemelhelo2827/TechSync/pull/22)) | `75dad1b` | The demo seed (D-097) |
| `feat/tests-routes-hashem` ([#23](https://github.com/hashemelhelo2827/TechSync/pull/23)) | `8c8bfde` | The graded peer suite for Hashem's routes, §10.3 row 4b (D-098) |
| `fix/server-messages-match-contract` ([#26](https://github.com/hashemelhelo2827/TechSync/pull/26)) | `94422f9` | Hashem's endpoints answer with the fake API's messages (D-101) |
| `feat/e2e-money-spine` ([#27](https://github.com/hashemelhelo2827/TechSync/pull/27)) | `dc7f2e4` | `e2e/`: the money spine through the real client, a page walk, parity (D-102) |
| `feat/tests-routes-youssef` ([#28](https://github.com/hashemelhelo2827/TechSync/pull/28)) | `2a376d8`, `fff5fe3` | The peer suite for this lane, §10.3 row 4a, which §10.3 gives to Hashem; Moaz wrote it, so Hashem reviews it as the peer. Also a reports bug it found (D-103) |
| `docs/notifications-question` ([#29](https://github.com/hashemelhelo2827/TechSync/pull/29)) | `6f5f144` | Notifications asked, not built (Q-014, D-104) |
| `feat/notifications` | — | Notifications: migration `021`, three `/me/notifications` endpoints, the header bell, seeded rows (D-106, closes Q-014) |

Each branch has server tests for its endpoints, and the endpoints were compared with
the fake API by a script that sends the same requests to both and diffs the
answers. Nothing of the lane is left: notifications landed last (D-106).

## Frontend

### Mostafa (`mostafaelshazly1`) — shell, Customer, Technician UI

- Scaffold, `lib/`, layout/shell, auth pages; Customer and Technician areas.
- Merged to `main` via squash PRs #4 (`646266b`) and #5 (`659bcf8`) together
  with Moaz's frontend work (see below); branch `feat/main-mostafa`
  (`b6b3052`, back-button navigation) pushed but not yet merged.
- W8: e2e money-spine walk, demo dry-run partner.

### Moaz (`Moaz-Amr-Mohammed`) — Company, Admin, Support, analytics UI (both frontend lanes in practice, see Q-005)

- Company / staff / support areas, Reports (8 managerial + 3 detailed),
  DataTable/StatCard/ChartCard components, the MSW fake API
  (`client/src/mocks/`) that defined the contracts the server now confirms,
  and the design system (`docs/design/`).
- Merged via PRs #3 (`a1b449f`, design prompt pack), #4 (`646266b`), #5
  (`659bcf8`).
- Built Youssef's backend lane (above), and wrote the client peer suite for
  Mostafa's pages (`shell`, `auth`, `jobs`, `account` and
  `customerTechnician.test.jsx`; D-099, branch `feat/tests-client-mostafa-pages`, [#24](https://github.com/hashemelhelo2827/TechSync/pull/24),
  `f7d30fa`).

## Design phase (repository history)

Initial design documents, team rules and the decision log landed in
`e87b391`/`eeb3bed`, with folder/lane structure fixed in PR #2 (`b73de4a`).
The schema report's revision history (report §6) records how the original
18-entity design became the 40-relation model.
