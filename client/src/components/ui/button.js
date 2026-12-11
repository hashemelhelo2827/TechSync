// Button looks shared by <button> and <Link>. Kept as class strings so either element can use them.
const base =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md px-[18px] text-[15px] font-semibold ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40'

export const button = {
  primary: `${base} cursor-pointer bg-ink text-card`,
  secondary: `${base} cursor-pointer border border-line bg-transparent text-ink hover:border-muted`,
  // small outlined link in the header
  ghost:
    'inline-flex h-9 items-center gap-2 rounded-md border border-line px-3.5 text-sm font-semibold text-ink ' +
    'hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&>svg]:size-4',
}

export const card = 'rounded-[10px] border border-line bg-card p-7 sm:p-9'
