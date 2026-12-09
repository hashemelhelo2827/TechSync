# AGENTS.md — working rules for TechSync

Read this file before you touch anything. It applies to AI agents and to humans
alike. If a rule here conflicts with a habit of yours, this file wins.

TechSync is a PostgreSQL + Express + React maintenance marketplace (Team 15,
Cairo University). The design phase is finished; the build has not started.

---

## 1. Source of truth — look it up, do not remember it

There is exactly one answer to every design question, and it is in a file:

| Question | File | Section |
|---|---|---|
| What tables/relations exist | `docs/schema/TechSync_Schema_Functionality_Report.md` | §3, §3.11 |
| What a column is called and its type | same | §3.12 |
| What a constraint, trigger or index enforces | same | §7 |
| What a status value may be | same | §3.12.2 |
| What business rule applies | same | §5 |
| Why a design choice was made | `DECISIONS.md` | — |
| What to build next | `PLAN.md` | §7 (W0–W8) |
| Where a file or folder goes | `PLAN.md` | §9 |
| Who owns what, who reviews, who tests | `PLAN.md` | §10 |
| What the course grades | `docs/requirements/DB_Project.pdf` | p.6–7 |

**Code that disagrees with these documents is a bug.** When you find a
disagreement, do not "fix" the document to match the code. Open a question
(§2) or fix the code.

The schema report is the authoritative description of the data model. It is
not a historical artefact and it is not optional reading.

---

## 2. No assumptions

1. If the documents answer the question, use that answer and cite the section
   in your commit or PR (`report §7 C13`).
2. If they do not answer it, **stop and ask**. Do not invent a table, column,
   status value, endpoint, seed field, or naming scheme.
3. If nobody is available to answer, append the question to `DECISIONS.md`
   under **Open questions**, leave the code unchanged, and say what is blocked.
   Do not implement a guess behind a `TODO`.
4. Names are never guessed: table names come from §3.11, column names and
   types from §3.12, allowed values from §3.12.2.
5. If two documents disagree with each other, that is a bug report to the
   maintainer, not a licence to pick one.

A wrong assumption that compiles is more expensive than a blocked task.

---

## 3. Every edit updates the source, in the same PR

Documentation is part of the change, not a follow-up ticket.

| If you change | You must also update |
|---|---|
| a relation (add, rename, delete) | §3, §3.11, §3.12, `PLAN.md` §3.1 |
| a column or its type | §3.12, §7 if a constraint is affected |
| a constraint, trigger, index | §7 |
| a stored procedure | `PLAN.md` §3.2 (and §7 if it enforces a rule) |
| a report view | `PLAN.md` §3.3 |
| a business rule | §5 |
| an API endpoint | `PLAN.md` §4 |
| **anything at all** | one new row in `DECISIONS.md` |

### The relation-count tripwire

The model has **40 relations**. If a change makes it 41 or 39, five places must
change in the same commit:

1. the count in §3's introduction
2. the name map, §3.11
3. the column contract, §3.12
4. the table list in `PLAN.md` §3.1
5. a `DECISIONS.md` row explaining why

A PR that changes one of those five and not the others is rejected on sight.

---

## 4. Log every decision

Append to `DECISIONS.md`. Never edit or delete an existing entry — supersede it
with a new ID and say which one it replaces. One row per decision, with the
reason and the alternative you rejected. If you made no decision (typo, test,
formatting), write "no decision" in the PR description instead of a row.

---

## 5. Git rules

- **Never commit directly to `main`.** Never `git push origin main`.
- Never `--force`, never rewrite published history, never delete a remote branch
  someone else is using.
- Branch names: `feat/…`, `fix/…`, `docs/…`, `chore/…`, `refactor/…`.
  Example: `feat/orders-company-id`.
- Commits: `type(scope): summary` — `feat(orders): require company_id on order`.
  Body explains *why*, not what the diff already shows.
- Push your branch, open a pull request, request **one reviewer who is not you**.
- Merge only after approval and green checks. Squash merge. Delete the branch.
- One logical change per PR. If the diff touches three unrelated areas, split it.
- If you are an agent: you may branch, commit and push a **feature branch**, and
  open a pull request. You may not merge, approve, or touch `main`.

The repository is **private**. Do not make it public, and do not add
collaborators, without the maintainer's explicit approval: it contains course
material and personal data in the seed.

---

## 6. Before you commit

Run the project checks and paste the output into the PR description:

```
npm run check      # once the script exists: docs + schema invariants
npm test           # once tests exist
```

Until those scripts exist, run the manual invariants:

- relation count in the report is still 40, and §3.11 / §3.12 list 40 rows each
- every table named in `PLAN.md` §3.1 appears in §3.11 and §3.12
- every `sp_*` named in `PLAN.md` is defined in its §3.2 table
- no dangling reference to a file that no longer exists
- no secret, password or token in the diff

---

## 7. Never

- Never edit `docs/requirements/DB_Project.pdf`.
- Never delete `PLAN.md` or the schema report.
- Never commit `.env`, `node_modules`, or any plaintext password.
- Never add a status value that is not in §3.12.2.
- Never change a table name without updating §3.11, §3.12 and `PLAN.md`.
- Never bypass the pre-push hook with `--no-verify`.
- Never state a fact about the schema from memory. Cite the section.

---

## 8. When you are unsure

Ask. A question costs one message. A wrong schema costs a rewrite of the
migrations, the seed, the procedures and the report.
