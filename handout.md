# TechSync frontend: architecture and UI patterns (handout)

A two-page orientation to `client/`. It summarises; it does not decide. When this
handout and a source disagree, the source wins: `PLAN.md` (what and where),
`DECISIONS.md` (why), `docs/api/CONTRACT.md` (request/response shapes), the
schema report (names and values). Rules for working in the repo: `AGENTS.md`.

---

## 1. Stack (D-029, D-032, D-036)

| Concern | Choice |
|---|---|
| Build | Vite 8, React 19, plain JS, Node ≥ 20.19 |
| Routing | React Router 7 |
| Styling | Tailwind 4 (`@tailwindcss/vite`), tokens in `src/styles/index.css` |
| Forms | react-hook-form + zod (`@hookform/resolvers`) |
| Charts | recharts (loaded only by the pages that chart) |
| Icons / motion | `lucide-react` (`lucide` for imperative SVG), `motion` |
| Fake API | MSW 2.15: service worker in dev, `msw/node` in tests (D-033) |
| Tests / lint | Vitest 4 + Testing Library + jsdom 27; oxlint |

Scripts (in `client/`): `npm run dev`, `build`, `test`, `lint`.

## 2. Folder map (`PLAN.md` §9)

```text
client/src/
├─ main.jsx            starts the fake API (dev only), then renders <App/>
├─ App.jsx             routes: PAGES and SUBPAGES per area, all lazy-loaded
├─ lib/                api.js, useApi.js, auth/, roles.js, theme.js, format.js,
│                      env.js, jobs.js, company.js, validation/*.js (zod schemas)
├─ mocks/              seed.js, db.js, handlers/<group>.js (one per PLAN §4 group)
├─ styles/index.css    colour tokens, light/dark, shadows, animation classes
├─ assets/             brand/ (logo SVGs), roles/ (area illustrations)
├─ components/
│  ├─ ui/              generic building blocks (Table, StatCard, Modal, …)
│  ├─ layout/          AppLayout, AuthLayout, guards, nav.js
│  └─ domain/          TechSync-specific (JobTrack, RequestFacts, RoleArt, GlyphField)
├─ pages/<role>/       auth, customer, technician, company, shared
└─ test/               one suite per area + utils.jsx + setup.js
```

Rule of thumb: a page lives in its role's folder. A page two roles share goes in
`pages/shared/`. A component used by one page stays in that page file.

## 3. Areas, navigation and routing

- **Four areas, one per account type** (`lib/roles.js`): `/customer`,
  `/technician`, `/company`, `/staff`. Admin and support work share the one
  staff area and the one staff account (D-059), so `areaOf(user)` reads only
  `user_type`.
- **`components/layout/nav.js` is the single list of each area's pages.** It
  drives the sidebar *and* the routes. Each item has `path`, `label`, `Icon`,
  `covers` (the functionalities it implements) and an optional `show(user)`
  gate. A company sees Inventory/Orders/Sales only if `sellsParts`, and
  Technicians only if `employsTechnicians`.
- **`App.jsx`** builds routes from `NAV`. A path listed in `PAGES[area]` gets
  its lazy page. Anything else renders `NotBuilt`, which shows the `covers` text.
  `SUBPAGES` holds child routes (`requests/:id`, `jobs/:id/invoice`, …), and the
  parent sidebar item stays highlighted while one is open.
- **Guards** (`layout/guards.jsx`): `RequireArea` sends a signed-out visitor to
  sign in and someone in the wrong area to their own. `RequireItem` enforces
  `show`. `SignedOutOnly` wraps `/login` and `/register`; `/` redirects to `/register`, the front page (D-077).

**To add a page:** add or confirm the `nav.js` item, create
`pages/<role>/X.jsx`, register it in `PAGES` or `SUBPAGES`, add its mock handler,
and add a test.

## 4. Data flow

```text
page ─ useApi('/path') ─┐
page ─ api(path, {method, body}) ─┤→ lib/api.js → fetch(API_URL + path, Bearer token)
                                  │                 ├─ dev/tests: MSW handlers (mocks/)
                                  │                 └─ VITE_API_MOCKS=off: real server
```

- **`lib/api.js`** is the only place that calls `fetch`. It adds the Bearer
  token (from `localStorage`) and throws `ApiError(status, message, fields)` from
  the contract's `{ error: { message, fields } }` shape.
- **`lib/useApi.js`** handles GET-on-render. It returns
  `{ data, error, loading, reload, setData }`, keeps the old data while it
  reloads (no empty flash), aborts on unmount, and skips the request when
  `path` is `null` (for a conditional fetch).
- **Auth** (`lib/auth/AuthProvider.jsx`, `useAuth()`) has three states:
  `status: loading | signed-in | signed-out`. It checks a saved token with
  `GET /auth/me` and exposes `login`, `register`, `logout` and `updateUser`
  (keeps the shell's copy of the user current after a profile edit).
- **The fake API** (`mocks/`) uses the schema report's table and column names.
  Its tables persist in `localStorage` under `SEED_VERSION`, and
  `resetDb()` restores the seed. Fake tokens are `mock.<user_id>`. Handler order
  in `handlers/index.js` matters, because specific paths must come before
  generic ones. Switching to the real server is a setting
  (`VITE_API_MOCKS=off`, `VITE_API_URL`), not a rewrite. The fake API is never
  in a production build.
- **Contract discipline:** endpoints come from `PLAN.md` §4, and their shapes
  from `docs/api/CONTRACT.md`. The frontend drafted the contract; the server owner
  confirms it. Never invent a field or a status value.

## 5. Page anatomy (the repeated pattern)

```jsx
export default function Page() {
  const { user } = useAuth()
  const list = useApi('/companies/me/orders')
  if (list.error) return <LoadError error={list.error} onRetry={list.reload} />
  if (list.loading) return <Loading label="Loading orders…" />
  // derive with lib/*.js helpers, format with lib/format.js, render tiles
}
```

**Forms:** `useForm({ resolver: zodResolver(schema) })` with schemas in
`lib/validation/`. On submit, a server `ApiError.fields` becomes per-field
`setError(name, …)`, or `setError('root', …)` when there are no fields. The
client's checks only help the user; the server checks again. After a mutation,
call `setData` with the returned row or `reload()`, and report the outcome in
`<Notice>` (a live region).

**Formatting** (`lib/format.js`): `money` / `moneyWhole` (EGP), `date`,
`dateShort`, `number`, `statusLabel`, `fullName`, `initialsOf`, `axisTicks`
(clean chart ticks).

## 6. Visual system (D-028, D-036, D-037, D-042, D-046)

- **Shell** (`AppLayout.jsx`): one rounded, translucent "glass" window
  (`--panel`, `shadow-window`) over a fixed night-blue→mint gradient with the
  animated hex `GlyphField` (it keeps its glyphs between updates and moves only those that
  end up under content, D-076). A solid blue **rail tab** flares out of the window's
  left edge (S-curve `RailCap`) with icon tooltips. Below `lg` it becomes a Menu
  dialog. The top bar holds the page title, a Light/Dark pill and an account chip
  that opens the Sign out menu.
- **Theme:** `<html data-theme>` is set before first paint and saved in
  `localStorage` (`useTheme()`). Tailwind's `dark:` variant follows it.
- **Tokens** (use the Tailwind names, never raw hex):

  | Token | Role |
  |---|---|
  | `bg`, `panel`, `panel-solid`, `card`, `line`, `select` | surfaces, hairlines, hover |
  | `ink`, `muted` | text |
  | `accent` (+`-soft`, `-text`, `-ink`) | actions, the current day, selection |
  | `brass` (+`-soft`) | ratings, time off, "lowest price" |
  | `series-1`, `grid` | the single chart series and its gridlines |
  | `good`, `warning`, `critical`, `danger` | status and errors only |
  | `font-display` | Orbitron, for the brand only |

- **Tiles:** pages use long frames (below) instead. `tile` in `ui/button.js` (`rounded-[20px]
  bg-card shadow-tile`, a 1 px ring in dark mode) is no longer imported; controls and cards
  nested inside a frame use the same classes inline.
- **Buttons** are class strings in `ui/button.js` (`primary`, `secondary`,
  `small`, `smallPrimary`, `accent`, `smallAccent`, `chip`, `onSpotlight`), so a
  `<button>` and a `<Link>` share one look.
- **Brand motif:** the hex nut appears in the logo, `Hex`, `JobTrack` markers,
  the `Spotlight` decoration and the glyph background.
- **Gradients** (D-053): `styles/gradients.js` holds 24 gradients (12 dark, 12 light): Moaz's 12 (D-053, D-055), 5 of Claude's for big surfaces (D-056, D-058) and 7 popular blues from uiGradients and WebGradients (D-058), with
  a measured `textSafe` strength each; `css(mode, name)` gives a CSS background. Take gradients
  from there, never paste a new one inline. Every frame and shape outline, and the add tiles' dashed border, is
  black in light mode and white in dark (`--outline`, Tailwind `outline` colour, D-065); profiles add `.is-deep` for a darker shade over the gradient.
- **Shape containers** (D-050, D-055): every one-figure summary card is drawn as a workshop
  object: hex nut, wrench, parcel, truck, cog, clipboard, caliper, hard hat, bolt, toolbox,
  drone or oil can, outlined in three tones (blue, brass, steel) and filled with a gradient
  from `styles/gradients.js` (`tint` prop). Pick the object by what the figure is about
  (money in escrow = nut, orders = parcel, parts = bolt, team = toolbox, rating = hard hat).
  Their working parts move (D-051, D-052): the nut,
  socket and cog turn slowly, the wheels roll, the chart cogs spin, the sheet's dog-ear lifts,
  the caliper's jaw slides and the drone's rotors spin.
- **Long frames** (D-056): every other box (tables, forms, lists, charts) is drawn as a
  workshop object that grows with its content: `className={frame.kind}` plus
  `<FrameArt kind="…" />` as the first child (`components/ui/frame.js`, `FrameArt.jsx`).
  Kinds by content: `track` lists and tables, `conveyor` orders, `toolbox` forms and cart,
  `clipboard` requests, reviews, receipts, `bolt` a job's steps, `caliper` technicians,
  `rack` charts, `bin` a part for sale, `tower` time (booking, free times) and short forms, `cogstack` a
  column of counts, one cog per `data-tier` child (D-063; unused since D-067, the staff overview stacks `CogShape`s instead). `Table` takes `frame` (default `track`, `null` when nested). Each idles:
  rivets turn, rollers spin, the handle lifts, the clip swings, threads screw, the jaw slides,
  nuts drop into bins, the tower's and the cogstack's gears turn.
- **Overview hero:** `RoleArt` (the area's illustration, a still plus CSS-stepped
  patches) above "Hi, {first name}!", beside a grid of shape containers.

## 7. Component kit

| Component | Use it for |
|---|---|
| `Table` | data lists; `columns[{key, header, cell, sort?, align?}]`, sortable with `aria-sort` |
| `*Shape` + `ShapeStat` | one figure + label + note inside a workshop object (`components/ui/Shapes.jsx`); `attention` replaces the note with what needs action, in words only (no dot, D-074). `StatCard` is the plain fallback, unused by pages now |
| `ChartCard` + `BarChart` | a chart with a "Show table" toggle (no value is reachable only by hovering) |
| `StatusBadge` | a §3.12.2 status as dot + word; status maps to a tone |
| `Tag` | soft pill for categories/skills (not for statuses) |
| `Spotlight` | the page's one gradient "do this next" card |
| `TileHeader`, `AddTile`, `ProgressRing`, `MiniBar`, `Rating`, `DateStrip` | tile vocabulary from the reference image |
| `Modal` | native `<dialog>`: focus trap, Escape, focus return |
| `Field`, `SelectField`, `Segmented` | labelled inputs wired to hints and errors; radio-group filters |
| `Loading`, `LoadError`, `Notice`, `BackLink` | page states, action results, sub-page back links |
| `JobTrack`, `RequestFacts` | the job loop as hex steps; a request's key facts |
| `BadgeMedal` | a badge as a hex medallion in its rung's metal; `earned={false}` draws it colourless (D-068) |
| `Rewards` (in `pages/shared/Points.jsx`) | what points buy: each usable reward with "Get it" or the points still needed, then ready and used rewards (D-075) |
| `MessageLink` | "Message" on any page that shows another person: opens Messages at the open conversation with them, else a new one (D-072) |
| `HexNutShape`, `WrenchShape`, `ParcelShape`, `TruckShape`, `CogShape`, `ClipboardShape` | summary cards drawn as workshop objects; content is a flexbox inside the shape (D-050) |
| `CogLineChart` | a line chart whose points are cogs holding their values; use inside `ChartCard` |

## 8. Non-negotiables

1. **Colour never carries meaning alone.** Every status dot has a word, and every
   chart has a table view.
2. **One chart series colour** (`series-1`). Bars are ≤ 24 px with a 4 px
   rounded end. Ticks come from `axisTicks`.
3. **Accessibility:** visible focus rings (light rings on the dark rail),
   screen-reader labels on icon-only controls, live regions for results, and
   `prefers-reduced-motion` stops every animation.
4. **One `Spotlight` per page**, the only solid gradient. Shapes and frames take gradients from
   `styles/gradients.js` at their `textSafe` strength; never put a raw gradient on a box.
5. **Names come from the schema report** (§3.11/§3.12/§3.12.2). Every change
   gets a `DECISIONS.md` row, and a new endpoint also updates `PLAN.md` §4 and
   `CONTRACT.md` (`AGENTS.md` §3).

## 9. Testing

Tests use `test/utils.jsx` → `renderApp(path, { as: SEED.customer })`. It
renders the whole app at that path, already signed in, against the same MSW
handlers as dev. Use `SEED` ids rather than magic numbers.
`setup.js` resets the fake DB and `localStorage` after each test, fails on any
unhandled request, fakes reduced motion, and uses a 4 s async timeout (lazy
pages compile on first visit). The suites are `auth`, `shell`, `company`,
`jobs`, `account` and `App`.

## 10. Status (as of D-078)

| Area | Built | Still to build |
|---|---|---|
| Auth | Login, Register (story + 2-step form), demo accounts | — |
| Customer | Overview, Find technician → profile → book, New request, My requests → detail → checkout (with a reward, D-075) → review, Parts catalog (shared with technicians, D-078), Orders, Payments, Points and badges with rewards (D-068, D-075), leaderboard, challenges (D-069), Messages (D-072), Settings | — |
| Technician | Overview, Open requests, My jobs → detail → invoice, Availability, Parts (cart split per company, a reward on the largest order, D-075), Orders, Points and badges with rewards (D-068, D-075), leaderboard, challenges (D-069), Messages (D-072), Profile, Settings | — |
| Company | Overview, Inventory, Orders, Sales, Technicians, Reviews, Points and badges with payout bonuses (D-075, D-076), leaderboard, challenges (D-068, D-069), Messages (D-072), Profile, Settings (D-073) | — |
| Staff (`/staff`, admin + support) | Overview (meshed CogShape tower, D-067), Tickets, Service requests (D-064), Disputes, Payments (D-066), Users, Staff accounts (D-063), Reports (8 managerial + 3 detailed, D-060), Points rules (rewards, badges, challenges with previews, D-070, D-075), Messages (D-072), Settings (D-073) | — (no audit log, D-059) |

Open items that touch the frontend: Q-005 (who reviews the frontend PRs and writes their tests). Q-004 and
Q-008–Q-013 were closed by D-075. Everything the server must match is gathered for the
backend team in `docs/api/BACKEND_HANDOFF.md` (D-071); keep it current when an endpoint or rule changes.
