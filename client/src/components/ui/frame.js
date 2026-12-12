// Long frames (DECISIONS D-056): the class for an element drawn as a workshop object that grows with its content.
// Put the class on the element and <FrameArt kind="…" /> as its first child (components/ui/FrameArt.jsx).
// The class sets the outline's tone and a transparent border that keeps the content clear of the drawing's
// fixed parts (a bolt's head, a toolbox's handle); FrameArt draws the object behind the content at the element's
// exact size. Pick the object by what the box holds, not for variety:
//   track      wide lists and tables (the hex-notched modular track)
//   conveyor   orders on their way (belt and rollers)
//   toolbox    forms and a cart: things you fill in or pack
//   clipboard  work orders, requests, reviews, invoices, receipts
//   bolt       a job's steps, top to bottom (the threaded bolt)
//   caliper    a technician: their profile and their cards
//   rack       charts (a gear rack under the plot)
//   bin        one part for sale (a parts bin)
//   tower      time: booking and adding free times (a cog tower, clockwork)
export const frame = {
  bin: 'frame frame-bin',
  tower: 'frame frame-tower', cogstack: 'frame frame-cogstack',
  track: 'frame frame-track',
  conveyor: 'frame frame-conveyor',
  toolbox: 'frame frame-toolbox',
  clipboard: 'frame frame-clipboard',
  bolt: 'frame frame-bolt',
  caliper: 'frame frame-caliper',
  rack: 'frame frame-rack',
}
