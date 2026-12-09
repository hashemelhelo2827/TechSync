# Contributing to TechSync

Four people, one `main`, no direct pushes. This file is the human version of
`AGENTS.md`; when they disagree, `AGENTS.md` wins.

Repository is **private**. All four team members have write access. Nobody else
does. The roster is recorded in `DECISIONS.md` D-017.

---

## 1. One-time setup

```powershell
git clone https://github.com/hashemelhelo2827/TechSync.git
cd TechSync
git config core.hooksPath .githooks     # installs the pre-push guard
```

`core.hooksPath` is local to your clone. If you skip it, you can still push to
`main` by accident — so run it.

---

## 2. The loop

```powershell
git switch main
git pull
git switch -c feat/short-description

# work, then:
git add -A
git commit -m "feat(scope): summary"
git push -u origin feat/short-description
gh pr create --fill --reviewer <teammate>
```

Then someone else reviews. They approve, you squash-merge, the branch is deleted.

### Branch names

| Prefix | Use |
|---|---|
| `feat/` | new behaviour |
| `fix/` | broken behaviour |
| `docs/` | report, PLAN, AGENTS, DECISIONS |
| `chore/` | tooling, deps, config |
| `refactor/` | no behaviour change |

### Commit messages

```
feat(orders): require company_id on every order

One order is fulfilled by a single company (report §3.5, decision D-006).
A mixed cart becomes one order per company at checkout.
```

The subject stays under ~72 characters. The body says **why**. Do not describe
the diff — the reviewer can read it.

### Keep history linear

Rebase on `main` before opening the PR:

```powershell
git fetch origin
git rebase origin/main
```

Squash-merge is the only enabled merge method, so the PR lands as one commit.

---

## 3. Pull requests

The template asks five things. Answer all of them:

1. Which section of the source documents this change follows.
2. Which documents you updated, if any.
3. The `DECISIONS.md` row you added, or "no decision".
4. The output of the checks.
5. Anything a reviewer cannot see from the diff.

A PR without a reviewer stays open. Do not merge your own work.

### Reviewing

- Check the change against the cited section, not against your memory.
- If the PR changes schema, check all five places in the relation-count tripwire
  (`AGENTS.md` §3).
- Ask a question rather than leaving a vague "nit". Blocking a PR is fine.
- Approve only when you would be comfortable defending the change to the TA.

---

## 4. What is protected

| Rule | Enforced by |
|---|---|
| No direct push to `main` | branch protection + `.githooks/pre-push` |
| One approval required | branch protection |
| No force push, no deletion | branch protection |
| Linear history | squash merge only |
| Branch deleted after merge | repository setting, already on |

Only the last row is enforced by GitHub today. Branch protection and rulesets
both answer `403` on a private repository under a free account, so the hook is
what actually stops a `main` push. Treat it as binding even though GitHub is
not checking.

If branch protection is unavailable on the current GitHub plan, the pre-push
hook and this document are the only guard. Treat them as binding.

> **Current status (2026-12-09):** protection is not enabled. GitHub answers
> `403 Upgrade to GitHub Pro or make this repository public` for both branch
> protection and rulesets on a private repository under a free personal account.
> The hook below is therefore the active guard on every clone. See
> `DECISIONS.md` D-015 and Q-003.

---

## 5. Secrets and data

- `.env` is never committed. Copy `.env.example` and fill it locally.
- The demo password is read from `DEMO_PASSWORD` in `.env`; it is never written
  into source or seed files.
- The seed uses realistic but fictional Egyptian names and phone numbers. Do not
  add a real person's data.

---

## 6. Course access

The repository is private because it contains course material
(`docs/requirements/DB_Project.pdf`) and personal-looking seed data.

At submission, the TA needs to read it. Choose one, and record the choice in
`DECISIONS.md`:

- add the TA as a **read-only** collaborator, or
- make the repository public for the grading window and revert afterwards.

Do not decide this at the last minute.
