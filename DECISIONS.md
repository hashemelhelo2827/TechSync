# Decisions

Append-only. Never edit or delete an entry — supersede it with a new ID and say
which one it replaces. Every schema, scope or process decision lands here, with
the reason and the alternative that was rejected.

| ID | Date | Area | Decision | Why | Alternative rejected |
|---|---|---|---|---|---|
| D-001 | 2026-12-09 | Accounts | **Four account types**: Customer, Technician, Company, Staff. Supplier is absorbed into `companies` via `company_type ∈ {technician_only, supplier_only, both}`. | The course requires 2–4 user types; the drawn design had six. Selling parts is a capability, not a separate identity. | Six types as drawn (`Supplier`, `Admin`, `Support` separate). |
| D-002 | 2026-12-09 | Accounts | Staff = Admin + Support through `staff.role`. | Two staff roles differ by permission, not by data. | Two separate subtype tables. |
| D-003 | 2026-12-09 | Schema | The model has **40 relations**. `skill` and `qualification` stay as tables (`technician_skills`, `technician_qualifications`), not text columns. | Multivalued attributes get their own relation, which is the textbook normal form and keeps fuzzy search on a single value. | Delimited text columns (rejected: not 1NF, and `similarity()` would compare the whole list). |
| D-004 | 2026-12-09 | Reviews | A review targets **exactly one of five subjects** (customer, technician, company, part, service), enforced by `num_nonnulls(...) = 1`. | The drawn model forced every review to be about an order. | Review total on `order`, as drawn. |
| D-005 | 2026-12-09 | Money | `Transaction` is stored as `payments`, settles an **order XOR a service request**, and carries `payee_technician_id` or `payee_company_id`. | A service could otherwise never be paid; escrow needs a destination. | Payment linked to orders only, as drawn. |
| D-006 | 2026-12-09 | Orders | **One order, one company.** `orders.company_id` is NOT NULL; `order_items` key is `(order_id, part_id)` with `company_id` pinned by two composite foreign keys. A cart spanning companies splits into one order per company at checkout. | A supplier ships its own goods; a multi-seller order has no single payee and no single delivery. | Ternary `order_item` key allowing several sellers per order (rejected: fan trap, ambiguous payee). |
| D-007 | 2026-12-09 | Scheduling | Slot ↔ request is **strictly 1:1** via `UNIQUE (slot_id)`. `Is_Booked` is derived and never stored; `technician_slots.is_blocked` is the only stored flag. | A stored booked flag can contradict the request that occupies the slot. | `Is_Booked` boolean as drawn. |
| D-008 | 2026-12-09 | Security | The demo password is read from `DEMO_PASSWORD` in `.env` and hashed at seed time. No password appears in source. | `DB_Project.pdf` grades hardcoded passwords, and the seed would otherwise contain one. | A literal password in the seed file (rejected: fails the requirement). |
| D-009 | 2026-12-09 | Procedures | **Nine** stored procedures, including `sp_respond_booking` for technician accept/decline. | The course requires ≥5; nine covers every multi-table write and gives one clear home for the booking response. | Eight procedures with accept/decline as a bare `UPDATE`. |
| D-010 | 2026-12-09 | Schema | Status columns are `text + CHECK`, not `ENUM`. Money is `numeric(12,2)`, time is `timestamptz`. | Adding a status then costs one `ALTER` of a constraint, not a type migration. | PostgreSQL `ENUM` types (rejected: painful to extend, and the values become a type dependency). |
| D-011 | 2026-12-09 | Search | Fuzzy skill search uses `pg_trgm` GIN indexes on `technician_skills.skill`, `services.name`, `parts.name`. Slot overlap uses `btree_gist`. | `'skell'` should still find `'skill (electrical)'`; both extensions ship with PostgreSQL 16. | Application-side fuzzy matching (rejected: unindexed full scans). |
| D-012 | 2026-12-09 | Deletes | Delete behaviour is decided **per relation**, not globally. `users` is RESTRICT from every transactional table (accounts are deactivated, never deleted); `ON UPDATE CASCADE` everywhere. | Deleting a user must not destroy orders, payments or the points ledger; a cascade is only safe for pure child rows. | Global `CASCADE` (rejected: destroys reporting data). |
| D-013 | 2026-12-09 | Naming | The report keeps the names as drawn (`Transaction`, `Order`, `REVIEW`, `earns`); SQL uses snake_case plural tables and columns, mapped in report §3.11 and §3.12. | Keeps the document comparable to the submitted diagram while the code stays idiomatic PostgreSQL. | Renaming the diagram entities in the report (rejected: the document would stop matching what was submitted). |
| D-014 | 2026-12-09 | Process | Repository is **private**, work lands through pull requests with one reviewer. Agents may push feature branches but never merge or push `main`. | Course material and seed data should not be public; a second pair of eyes catches schema drift. | Direct pushes to `main` on a public repo. |
| D-015 | 2026-12-09 | Process | `main` is guarded by the committed `.githooks/pre-push` hook, because GitHub refuses both branch protection and repository rulesets on a private repository under a free personal account (`HTTP 403: Upgrade to GitHub Pro`). Enable server-side protection as soon as Pro is available. | The hook blocks `main` pushes and non-conforming branch names on every clone that runs `git config core.hooksPath .githooks`; it is the strongest guard available without a paid plan. | A public repository (rejected: contains course material and seed data) or a paid plan right now. |
| D-016 | 2026-12-09 | Process | Server-side repository settings are set to **squash merge only**: merge commits and rebase merges are disabled and `delete_branch_on_merge` is on. Auto-merge stays off. | These settings are free on a private repository and they enforce the "one PR, one commit, branch deleted" rule without depending on anyone's local hook. | Leaving all three merge methods enabled, which allows a merge commit to bypass linear history. |
| D-017 | 2026-12-09 | Process | The team is **four people**: `hashemelhelo2827` (maintainer), `mostafaelshazly1`, `Youssef9151`, `Moaz-Amr-Mohammed`. All three are collaborators with `push` (write) permission and must accept the invitation before they can push a branch or review a PR. | Write access is enough for the branch → PR loop; nobody but the maintainer merges. A roster in the repo answers "who is allowed to see this?" without guessing. | Assuming the team size (the first draft of this file said "five people", which was never stated). |

## Open questions

| ID | Question | Blocks | Asked of | Status |
|---|---|---|---|---|
| Q-001 | The design-phase schema report has not been supplied yet. The 40 relations must be diffed against it before submission. | Final report sign-off | maintainer | open |
| Q-002 | At submission the TA needs read access: add them as a read-only collaborator, or make the repository public for the grading window? | Hand-in | maintainer | open |
| Q-003 | GitHub will not enable branch protection on a private repository below Pro. Activate the Student Developer Pack (free Pro) so `main` protection can replace the hook as the primary guard? | Server-side protection | maintainer | open |

## Superseded

None yet.
