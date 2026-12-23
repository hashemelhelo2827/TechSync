<p align="center">
  <img src="client/src/assets/brand/techsync-logo.svg" alt="TechSync" width="320" />
</p>

<p align="center">
  <a href="https://techsync-mu.vercel.app"><img alt="Live Demo" src="https://img.shields.io/badge/Live_Demo-techsync--mu.vercel.app-000000?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-%E2%89%A520.19-339933?style=for-the-badge&logo=node.js&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-16%2B-4169E1?style=for-the-badge&logo=postgresql&logoColor=white">
  <img alt="Express" src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white">
</p>

# TechSync

TechSync is a full-stack maintenance-services marketplace where customers book or post repairs, technicians bid for the work, payments are held in escrow until completion, and every job ends with an invoice and a review. It is built as a PERN application — **PostgreSQL, Express 5, React (Vite)** — with four account areas: **Customer, Technician, Company, and Staff**.

> **Live app:** [techsync-mu.vercel.app](https://techsync-mu.vercel.app)

## Features

- **Customer area** — browse the service catalog, post a request (optionally booking a technician slot), compare bids, pay into escrow, order parts, review completed jobs, and collect points, badges, challenges, and rewards.
- **Technician area** — publish availability slots, find open requests, place and respond to bids, manage skills and qualifications, start and complete jobs, invoice for work, and track ratings and earnings.
- **Company area** — manage the company profile, inventory and parts, technicians, orders, sales, reviews, and payout accounts.
- **Staff and Support area** — manage users and admins, payments, disputes, support tickets, the audit log, catalog items, and the points rule builder (badges, challenges, rewards), plus managerial and detailed reports.
- **Platform** — JWT authentication with bcrypt password hashing, role-based access for the four account types, SQL-enforced constraints and triggers, nine stored procedures, and eleven report views.
- **Cross-cutting** — real-time-style notifications bell, chats between customers and technicians, disputes, and a fully seeded demo dataset.

## Database design

TechSync is modeled as **40 relations** with constraints C01–C32, triggers T1–T7, **9 stored procedures**, and **11 report views**. The full column contract, domains, and business rules are in the [Schema & Functionality Report](docs/schema/TechSync_Schema_Functionality_Report.md).

### ER diagram

<img src="docs/schema/images/er-diagram.svg" alt="TechSync ER diagram: entities, relationships, and cardinalities" width="100%" />

### Relational schema

<img src="docs/schema/images/schema-diagram.svg" alt="TechSync relational schema: 40 relations with primary and foreign keys" width="100%" />

The source diagrams are in [`docs/schema/diagrams/`](docs/schema/diagrams/) (`.drawio`); `npm run schema:pdf` renders them into the schema report and ERD PDFs.

## Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 8, React Router 7, Tailwind CSS 4, Recharts, React Hook Form + Zod, MSW (fake API for offline UI development) |
| **Backend** | Node.js ≥ 20.19, Express 5, `pg`, `bcryptjs`, `jsonwebtoken`, Zod |
| **Database** | PostgreSQL 16+ — 40 relations, constraints C01–C32, triggers T1–T7, 9 `sp_*` stored procedures, 11 report views |
| **Testing** | Node `node:test` + Supertest, Vitest + Testing Library, SQL assertion suites, browser and API parity E2E scripts |
| **Deployment** | Vercel Services (`vercel.json`) with managed PostgreSQL (Neon) over `DATABASE_URL` |

## Project structure

```text
TechSync/
├── client/          React + Vite SPA (customer, technician, company, staff areas; MSW fake API)
├── server/          Express 5 API (routes, services, validators, tests)
├── db/              migrations, reference and demo seeds, runners, SQL test suites
├── e2e/             browser-driven money spine, page walk, and fake-API parity checks
├── docs/            schema report, API contract, backend architecture, diagrams
├── vercel.json      Vercel Services configuration (frontend + backend)
└── package.json     root scripts for db, tests, dev, e2e, and schema builds
```

## Getting started

### Prerequisites

- Node.js ≥ 20.19
- PostgreSQL 16+
- npm

### Setup

```powershell
# Create the role and both databases (password is whatever .env carries)
psql -U postgres -c "CREATE ROLE techsync LOGIN PASSWORD '...';"
psql -U postgres -c "CREATE DATABASE techsync_dev  OWNER techsync;"
psql -U postgres -c "CREATE DATABASE techsync_test OWNER techsync;"

copy .env.example .env        # fill in PGPASSWORD, JWT_SECRET (>= 32 chars), DEMO_PASSWORD

npm install                   # root tooling and db runners
npm --prefix server install   # API dependencies
npm --prefix client install   # SPA dependencies

npm run db:create             # verify both databases are reachable
npm run db:reset              # migrate 001..025 and load reference + demo seeds
npm test                      # document invariants + SQL suites + API suites
npm run dev                   # API on http://localhost:4000  (GET /health)
npm --prefix client run dev   # client on http://localhost:5173
```

The client runs against its MSW fake API by default. To point it at the real server, create `client/.env.local`:

```env
VITE_API_MOCKS=off
VITE_API_URL=http://localhost:4000
```

### Demo accounts

The demo seed creates one sign-in account per area. Every demo account uses the password in `DEMO_PASSWORD`, hashed at seed time — no password is stored in the repository.

| Area | Email |
|---|---|
| Customer | `mariam.elsayed@techsync.test` |
| Technician | `ahmed.mostafa@techsync.test` |
| Company | `hany@deltaautocare.test` |
| Staff (admin) | `nour.hassan@techsync.test` |

## Environment variables

One `.env` at the repository root serves the API and the `db/scripts` runners. See `.env.example` for every key; `.env` is gitignored and must never be committed.

| Key | Purpose |
|---|---|
| `DATABASE_URL` | Hosted PostgreSQL connection string (alternative to `PGHOST`–`PGDATABASE`) |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | Local PostgreSQL connection |
| `PGDATABASE_TEST` | Database rebuilt by `npm run db:test`; never the dev database |
| `PORT` | API port (default `4000`) |
| `NODE_ENV` | `development`, `test`, or `production` |
| `CLIENT_ORIGIN` | Comma-separated CORS allowlist (defaults to `http://localhost:5173`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS` | Authentication and password hashing |
| `DEMO_PASSWORD` | Password for every demo account, hashed at seed time |

## Scripts

| Command | What it does |
|---|---|
| `npm run check` | Verify document invariants (40 relations, C01–C32, T1–T7, 9 procedures, unique decision IDs) |
| `npm run db:create` | Verify both databases exist |
| `npm run db:migrate` | Apply pending `db/migrations/*.sql` |
| `npm run db:seed` | Load reference seed and demo seed |
| `npm run db:reset` | Drop, migrate, and seed the dev database |
| `npm run db:test` | Rebuild `techsync_test` and run every SQL test suite in a rollback |
| `npm run server:test` | Run the API test suites against `techsync_test` |
| `npm test` | Run document checks, SQL suites, and API suites in order |
| `npm run dev` / `npm start` | Start the API in watch mode / plain mode |
| `npm run e2e` | Drive the money spine through the client against the running API |
| `npm run e2e:walk` | Visit every page of each demo area against the running API |
| `npm run e2e:parity` | Compare fake API and real server responses request by request |
| `npm run schema:pdf` | Build the schema report and ER diagram PDFs into `TechSync_Schema/` |
| `npm run schema:diagrams` | Regenerate the `.drawio` diagrams from the ER model |
| `npm --prefix client run build` | Production build of the SPA |
| `npm --prefix client test` | Run the Vitest client test suite |
| `npm --prefix client run lint` | Lint the client with Oxlint |

## Testing

```bash
npm test                      # invariants + SQL suites + API suites
npm --prefix client test      # client component and page tests
```

The end-to-end scripts need both servers running against the demo seed (`npm run db:reset`, `npm run dev`, then the client with `VITE_API_MOCKS=off`). `E2E_APP_URL` and `E2E_API_URL` point the scripts at other hosts; `BROWSER` selects the browser binary.

## Deployment

Production is deployed on **Vercel** at [techsync-mu.vercel.app](https://techsync-mu.vercel.app).

- `vercel.json` defines two Vercel Services: `frontend` (`client/`, with SPA fallback) and `backend` (`server/src/vercel.js`, the Express app wrapped as a serverless function).
- Requests to `/api/*` are rewritten to the backend with the `/api` prefix stripped; every other path serves the SPA.
- Production environment variables on Vercel: `DATABASE_URL` (Neon PostgreSQL), `JWT_SECRET`, `NODE_ENV=production`, and `VITE_API_URL=/api`.

To deploy the current branch to production:

```bash
npx vercel --prod
```

## Documentation

| Question | Document |
|---|---|
| Scope, waves, endpoints, and ownership | [`PLAN.md`](PLAN.md) |
| Data model, column contract, domains, and rules | [`docs/schema/TechSync_Schema_Functionality_Report.md`](docs/schema/TechSync_Schema_Functionality_Report.md) |
| API request and response contracts | [`docs/api/CONTRACT.md`](docs/api/CONTRACT.md) |
| Backend structure and request lifecycle | [`docs/backend/ARCHITECTURE.md`](docs/backend/ARCHITECTURE.md) |
| Why each design choice was made | [`DECISIONS.md`](DECISIONS.md) |
| Working rules for contributors | [`AGENTS.md`](AGENTS.md) |

---

**Team 15** — [Hashem Elhelo](https://github.com/hashemelhelo2827) · [Youssef](https://github.com/Youssef9151) · [Mostafa](https://github.com/mostafaelshazly1) · [Moaz](https://github.com/Moaz-Amr-Mohammed)

Cairo University, Faculty of Engineering, Computer Engineering Department.
