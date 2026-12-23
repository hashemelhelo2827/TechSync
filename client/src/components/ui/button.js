// Button looks shared by <button> and <Link>. Kept as class strings so either element can use them.
const base =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md px-[18px] text-[15px] font-semibold ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40'

export const button = {
  primary: `${base} cursor-pointer bg-ink text-card`,
  danger: `${base} cursor-pointer bg-danger text-white hover:brightness-110`,
  secondary: `${base} cursor-pointer border border-line bg-transparent text-ink hover:border-muted`,
  // small outlined link in the header
  ghost:
    'inline-flex h-9 items-center gap-2 rounded-md border border-line px-3.5 text-sm font-semibold text-ink ' +
    'hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&>svg]:size-4',
  // compact actions inside tables and cards
  small:
    'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-medium text-ink ' +
    'hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:size-3.5',
  smallPrimary:
    'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-ink px-2.5 text-[13px] font-semibold text-card ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:size-3.5',
}

// accent actions: the add tile's plus, a selected day, small "do this" buttons on a tile
button.accent = `${base} cursor-pointer bg-accent text-accent-ink hover:brightness-110`
button.smallAccent =
  'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 text-[13px] font-semibold text-accent-ink hover:brightness-110 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:size-3.5'
// a small icon + word action in a tile header ("Edit", "Share", "Clear" in the reference)
button.chip =
  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-muted hover:bg-select hover:text-ink ' +
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink [&>svg]:size-3.5'
// the white button inside a Spotlight card (components/ui/Spotlight.jsx), as the reference's "Find out more"
button.onSpotlight =
  'inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-[#1d3aa8] ' +
  'hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50'

export const card = 'rounded-[10px] border border-line bg-card p-7 sm:p-9'

// A tile in the signed-in app: rounded, no outline, a soft shadow in light mode and a hairline in dark
// (shadows don't read on a dark surface).
export const tile = 'rounded-[20px] bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line'
