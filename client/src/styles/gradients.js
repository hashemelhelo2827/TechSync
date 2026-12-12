// TechSync gradient library (DECISIONS D-053). Moaz's gradients, kept here as the one place to take them from.
// Twelve for dark mode, twelve for light (D-058 added seven popular blues and Claude's skywhite): Moaz's first eight (D-053), four named ones added later (D-055), and four
// of Claude's for the long frames (D-056: forge, deepsea, parchment, glacier); Moaz's later
// four were given as two or three hex stops without an angle, so they run at 135 degrees. Each is a CSS linear-gradient: `angle` in degrees (CSS convention: 90 =
// left to right, 135 = top-left to bottom-right, 225 = top-right to bottom-left) and `stops` as [oklch colour,
// position %]; the stops were exported interpolated in oklch, so drawing them in any colour space looks the same.
//
// textSafe: the strongest opacity at which the gradient can sit over a surface (white in light mode, --card in
// dark) with body text still readable on top: it keeps the mix at lightness >= 75% (light) or <= 42% (dark),
// which leaves ink and the shapes' note text at WCAG AA. 1 means the gradient can be used at full strength.
//
// Use:  css('dark', 'cobalt')        -> a CSS background value
//       DARK.cobalt / LIGHT.mist     -> the raw data (the shapes draw these as SVG gradients, components/ui/Shapes.jsx)

export const DARK = {
  dusk: {
    // plum shading into a dusty violet-blue. Lightness 24%–59%.
    angle: 90,
    textSafe: 0.5,
    stops: [
      ['oklch(23.62% 0.0744 322.73)', 0],
      ['oklch(24.07% 0.0742 323.98)', 3.2],
      ['oklch(24.60% 0.0741 325.76)', 6.5],
      ['oklch(25.22% 0.0739 327.94)', 9.7],
      ['oklch(25.91% 0.0737 330.36)', 12.9],
      ['oklch(26.69% 0.0734 332.88)', 16.1],
      ['oklch(27.53% 0.0731 335.35)', 19.4],
      ['oklch(28.44% 0.0727 337.61)', 22.6],
      ['oklch(29.41% 0.0721 339.52)', 25.8],
      ['oklch(30.44% 0.0714 340.92)', 29],
      ['oklch(31.52% 0.0706 341.68)', 32.3],
      ['oklch(32.67% 0.0695 341.76)', 35.5],
      ['oklch(33.95% 0.0681 341.49)', 38.7],
      ['oklch(35.33% 0.0663 340.91)', 41.9],
      ['oklch(36.80% 0.0644 340.00)', 45.2],
      ['oklch(38.32% 0.0623 338.75)', 48.4],
      ['oklch(39.88% 0.0603 337.15)', 51.6],
      ['oklch(41.44% 0.0584 335.19)', 54.8],
      ['oklch(42.99% 0.0566 332.88)', 58.1],
      ['oklch(44.50% 0.0552 330.19)', 61.3],
      ['oklch(45.94% 0.0542 327.11)', 64.5],
      ['oklch(47.30% 0.0536 323.60)', 67.7],
      ['oklch(48.68% 0.0535 319.13)', 71],
      ['oklch(50.10% 0.0538 313.74)', 74.2],
      ['oklch(51.53% 0.0545 307.70)', 77.4],
      ['oklch(52.94% 0.0553 301.27)', 80.6],
      ['oklch(54.31% 0.0563 294.69)', 83.9],
      ['oklch(55.60% 0.0574 288.24)', 87.1],
      ['oklch(56.78% 0.0584 282.18)', 90.3],
      ['oklch(57.84% 0.0594 276.75)', 93.5],
      ['oklch(58.74% 0.0601 272.21)', 96.8],
      ['oklch(59.45% 0.0606 268.84)', 100],
    ],
  },
  cobalt: {
    // deep navy into saturated cobalt blue. Lightness 25%–50%.
    angle: 135,
    textSafe: 0.65,
    stops: [
      ['oklch(25.20% 0.1006 270.00)', 0],
      ['oklch(25.49% 0.1039 269.86)', 2.6],
      ['oklch(25.83% 0.1080 269.70)', 5.1],
      ['oklch(26.21% 0.1129 269.52)', 7.7],
      ['oklch(26.63% 0.1185 269.33)', 10.3],
      ['oklch(27.08% 0.1247 269.12)', 12.8],
      ['oklch(27.57% 0.1313 268.90)', 15.4],
      ['oklch(28.08% 0.1382 268.67)', 17.9],
      ['oklch(28.62% 0.1453 268.42)', 20.5],
      ['oklch(29.19% 0.1526 268.16)', 23.1],
      ['oklch(29.77% 0.1599 267.88)', 25.6],
      ['oklch(30.38% 0.1672 267.60)', 28.2],
      ['oklch(31.00% 0.1742 267.30)', 30.8],
      ['oklch(31.63% 0.1809 266.99)', 33.3],
      ['oklch(32.27% 0.1872 266.66)', 35.9],
      ['oklch(32.91% 0.1929 266.33)', 38.5],
      ['oklch(33.56% 0.1980 265.99)', 41],
      ['oklch(34.22% 0.2024 265.64)', 43.6],
      ['oklch(34.86% 0.2060 265.28)', 46.2],
      ['oklch(35.51% 0.2086 264.90)', 48.7],
      ['oklch(36.15% 0.2101 264.52)', 51.3],
      ['oklch(36.84% 0.2107 264.10)', 53.8],
      ['oklch(37.58% 0.2054 263.68)', 56.4],
      ['oklch(38.35% 0.1969 263.18)', 59],
      ['oklch(39.15% 0.1910 262.65)', 61.5],
      ['oklch(39.98% 0.1864 262.11)', 64.1],
      ['oklch(40.82% 0.1827 261.54)', 66.7],
      ['oklch(41.67% 0.1797 260.97)', 69.2],
      ['oklch(42.52% 0.1772 260.39)', 71.8],
      ['oklch(43.37% 0.1751 259.81)', 74.4],
      ['oklch(44.21% 0.1733 259.23)', 76.9],
      ['oklch(45.03% 0.1718 258.67)', 79.5],
      ['oklch(45.82% 0.1705 258.12)', 82.1],
      ['oklch(46.57% 0.1694 257.60)', 84.6],
      ['oklch(47.29% 0.1685 257.10)', 87.2],
      ['oklch(47.96% 0.1678 256.64)', 89.7],
      ['oklch(48.56% 0.1663 256.19)', 92.3],
      ['oklch(49.11% 0.1636 255.81)', 94.9],
      ['oklch(49.60% 0.1614 255.48)', 97.4],
      ['oklch(50.00% 0.1598 255.21)', 100],
    ],
  },
  signal: {
    // graphite through electric blue to teal. Lightness 23%–69%.
    angle: 90,
    textSafe: 0.4,
    stops: [
      ['oklch(22.83% 0.0124 295.31)', 0],
      ['oklch(25.59% 0.0537 275.23)', 16.7],
      ['oklch(34.65% 0.1433 262.55)', 33.3],
      ['oklch(46.85% 0.2094 261.52)', 50],
      ['oklch(56.70% 0.2131 258.34)', 66.7],
      ['oklch(63.39% 0.1516 244.59)', 83.3],
      ['oklch(68.90% 0.1102 185.41)', 100],
    ],
  },
  aurora: {
    // near-black, a cyan-to-violet band through the middle, near-black again. Lightness 6%–71%.
    angle: 135,
    textSafe: 0.35,
    stops: [
      ['oklch(5.96% 0.0116 227.59)', 0],
      ['oklch(7.13% 0.0147 232.68)', 2.6],
      ['oklch(8.23% 0.0164 229.76)', 5.1],
      ['oklch(9.54% 0.0186 227.74)', 7.7],
      ['oklch(11.17% 0.0214 226.38)', 10.3],
      ['oklch(13.22% 0.0252 225.60)', 12.8],
      ['oklch(15.79% 0.0300 225.36)', 15.4],
      ['oklch(18.98% 0.0362 225.67)', 17.9],
      ['oklch(22.94% 0.0441 226.53)', 20.5],
      ['oklch(28.55% 0.0555 227.62)', 23.1],
      ['oklch(35.65% 0.0702 228.87)', 25.6],
      ['oklch(43.58% 0.0872 230.38)', 28.2],
      ['oklch(51.63% 0.1056 232.23)', 30.8],
      ['oklch(59.12% 0.1246 234.55)', 33.3],
      ['oklch(65.35% 0.1436 237.44)', 35.9],
      ['oklch(69.64% 0.1592 240.99)', 38.5],
      ['oklch(71.35% 0.1598 245.40)', 41],
      ['oklch(70.67% 0.1585 251.09)', 43.6],
      ['oklch(68.13% 0.1694 257.82)', 46.2],
      ['oklch(64.24% 0.1905 265.20)', 48.7],
      ['oklch(59.49% 0.2103 272.82)', 51.3],
      ['oklch(54.39% 0.2180 280.30)', 53.8],
      ['oklch(49.44% 0.2223 287.23)', 56.4],
      ['oklch(45.13% 0.2221 293.23)', 59],
      ['oklch(41.70% 0.2160 298.37)', 61.5],
      ['oklch(38.33% 0.2001 304.09)', 64.1],
      ['oklch(34.94% 0.1767 309.99)', 66.7],
      ['oklch(31.60% 0.1553 315.42)', 69.2],
      ['oklch(28.36% 0.1363 319.77)', 71.8],
      ['oklch(25.28% 0.1198 322.38)', 74.4],
      ['oklch(22.36% 0.1022 322.66)', 76.9],
      ['oklch(19.73% 0.0855 319.92)', 79.5],
      ['oklch(17.34% 0.0724 313.03)', 82.1],
      ['oklch(15.13% 0.0605 301.43)', 84.6],
      ['oklch(13.08% 0.0496 286.54)', 87.2],
      ['oklch(11.22% 0.0399 269.84)', 89.7],
      ['oklch(9.60% 0.0308 254.25)', 92.3],
      ['oklch(8.24% 0.0197 242.41)', 94.9],
      ['oklch(7.07% 0.0143 231.33)', 97.4],
      ['oklch(5.99% 0.0108 217.82)', 100],
    ],
  },
  midnight: {
    // Midnight Calm: periwinkle into deep, steady navy. Lightness 36%–75% (D-055).
    angle: 135,
    textSafe: 0.35,
    stops: [['#9BAFD9', 0], ['#103783', 100]],
  },
  oceanic: {
    // Oceanic Flow: crisp sky into cobalt. Lightness 58%–83% (D-055).
    angle: 135,
    textSafe: 0.3,
    stops: [['#9FCCFA', 0], ['#0974F1', 100]],
  },
  forge: {
    // Claude's (D-056): banked embers: dark umber warming to copper, cooling to plum. Lightness 21%–31%, so any
    // strength keeps text readable; 0.85 lets the brass base show through. For brass-toned frames (clipboards).
    angle: 150,
    textSafe: 0.85,
    stops: [['oklch(21% 0.03 50)', 0], ['oklch(27% 0.06 55)', 40], ['oklch(31% 0.08 40)', 70], ['oklch(25% 0.06 330)', 100]],
  },
  // Popular blue gradients from the web (D-058), by their published names: uiGradients' Royal, Frost, Moonlit
  // Asteroid and Clear Sky. Lightness measured in oklch; textSafe by the rule above.
  royal: {
    // Royal (uiGradients): midnight to slate blue. Lightness 24%–35%.
    angle: 135,
    textSafe: 1,
    stops: [['#141E30', 0], ['#243B55', 100]],
  },
  frost: {
    // Frost (uiGradients): near-black navy rising to deep cobalt. Lightness 14%–42%.
    angle: 135,
    textSafe: 0.95,
    stops: [['#000428', 0], ['#004e92', 100]],
  },
  moonlit: {
    // Moonlit Asteroid (uiGradients): ink teal through slate to steel blue. Lightness 23%–42%.
    angle: 135,
    textSafe: 1,
    stops: [['#0F2027', 0], ['#203A43', 50], ['#2C5364', 100]],
  },
  clearsky: {
    // Clear Sky (uiGradients): ocean blue into indigo. Lightness 40%–46%.
    angle: 135,
    textSafe: 0.8,
    stops: [['#005C97', 0], ['#363795', 100]],
  },
  deepsea: {
    // Claude's (D-056): deep water: ink blue through a teal swell to indigo. Lightness 19%–30%. For large frames
    // full of text (tables), where a bright band would fight the rows.
    angle: 160,
    textSafe: 0.85,
    stops: [['oklch(19% 0.035 250)', 0], ['oklch(25% 0.06 225)', 45], ['oklch(30% 0.07 200)', 75], ['oklch(24% 0.06 265)', 100]],
  },
}

export const LIGHT = {
  prism: {
    // a pale spectrum: lilac, sky, mint, lime, peach, rose. Lightness 94%–97%.
    angle: 225,
    textSafe: 1,
    stops: [
      ['oklch(94.88% 0.0165 319.22)', 0],
      ['oklch(95.64% 0.0206 261.74)', 16.7],
      ['oklch(96.46% 0.0276 194.52)', 33.3],
      ['oklch(96.95% 0.0321 156.21)', 50],
      ['oklch(96.85% 0.0331 116.32)', 66.7],
      ['oklch(95.30% 0.0245 42.75)', 83.3],
      ['oklch(93.70% 0.0152 338.94)', 100],
    ],
  },
  tide: {
    // steel blue through mint to sand. Lightness 43%–89%.
    angle: 90,
    textSafe: 0.4,
    stops: [
      ['oklch(42.52% 0.0537 255.23)', 0],
      ['oklch(43.57% 0.0574 254.69)', 3.2],
      ['oklch(44.95% 0.0627 253.96)', 6.5],
      ['oklch(46.62% 0.0690 253.08)', 9.7],
      ['oklch(48.51% 0.0751 252.12)', 12.9],
      ['oklch(50.56% 0.0803 251.12)', 16.1],
      ['oklch(52.71% 0.0837 250.14)', 19.4],
      ['oklch(55.01% 0.0849 249.31)', 22.6],
      ['oklch(57.60% 0.0849 248.69)', 25.8],
      ['oklch(60.37% 0.0838 248.10)', 29],
      ['oklch(63.21% 0.0817 247.34)', 32.3],
      ['oklch(66.02% 0.0787 246.21)', 35.5],
      ['oklch(68.68% 0.0748 244.50)', 38.7],
      ['oklch(71.16% 0.0698 242.40)', 41.9],
      ['oklch(73.65% 0.0626 241.00)', 45.2],
      ['oklch(76.10% 0.0540 239.59)', 48.4],
      ['oklch(78.44% 0.0451 237.25)', 51.6],
      ['oklch(80.59% 0.0368 233.08)', 54.8],
      ['oklch(82.48% 0.0303 226.19)', 58.1],
      ['oklch(84.06% 0.0263 215.45)', 61.3],
      ['oklch(85.41% 0.0240 199.18)', 64.5],
      ['oklch(86.55% 0.0231 179.04)', 67.7],
      ['oklch(87.45% 0.0234 157.37)', 71],
      ['oklch(88.10% 0.0246 136.49)', 74.2],
      ['oklch(88.49% 0.0267 118.74)', 77.4],
      ['oklch(88.57% 0.0296 106.37)', 80.6],
      ['oklch(88.16% 0.0342 98.99)', 83.9],
      ['oklch(87.31% 0.0406 94.98)', 87.1],
      ['oklch(86.23% 0.0477 93.33)', 90.3],
      ['oklch(85.10% 0.0546 93.05)', 93.5],
      ['oklch(84.11% 0.0606 93.10)', 96.8],
      ['oklch(83.46% 0.0648 92.49)', 100],
    ],
  },
  mist: {
    // blue-grey fading to almost white. Lightness 76%–99%.
    angle: 90,
    textSafe: 1,
    stops: [
      ['oklch(75.98% 0.0344 260.16)', 0],
      ['oklch(76.43% 0.0342 259.68)', 3.2],
      ['oklch(77.01% 0.0340 259.07)', 6.5],
      ['oklch(77.68% 0.0337 258.35)', 9.7],
      ['oklch(78.44% 0.0334 257.55)', 12.9],
      ['oklch(79.26% 0.0330 256.67)', 16.1],
      ['oklch(80.13% 0.0326 255.75)', 19.4],
      ['oklch(81.01% 0.0322 254.81)', 22.6],
      ['oklch(81.90% 0.0317 253.85)', 25.8],
      ['oklch(82.77% 0.0311 252.91)', 29],
      ['oklch(83.59% 0.0305 252.00)', 32.3],
      ['oklch(84.38% 0.0299 251.12)', 35.5],
      ['oklch(85.19% 0.0291 250.25)', 38.7],
      ['oklch(86.00% 0.0284 249.38)', 41.9],
      ['oklch(86.83% 0.0275 248.49)', 45.2],
      ['oklch(87.65% 0.0266 247.60)', 48.4],
      ['oklch(88.48% 0.0257 246.69)', 51.6],
      ['oklch(89.29% 0.0247 245.77)', 54.8],
      ['oklch(90.09% 0.0237 244.82)', 58.1],
      ['oklch(90.88% 0.0226 243.86)', 61.3],
      ['oklch(91.64% 0.0215 242.87)', 64.5],
      ['oklch(92.37% 0.0203 241.84)', 67.7],
      ['oklch(93.12% 0.0189 240.71)', 71],
      ['oklch(93.88% 0.0173 239.48)', 74.2],
      ['oklch(94.64% 0.0157 238.19)', 77.4],
      ['oklch(95.39% 0.0139 236.87)', 80.6],
      ['oklch(96.11% 0.0122 235.57)', 83.9],
      ['oklch(96.79% 0.0105 234.32)', 87.1],
      ['oklch(97.41% 0.0090 233.16)', 90.3],
      ['oklch(97.97% 0.0076 232.12)', 93.5],
      ['oklch(98.44% 0.0064 231.24)', 96.8],
      ['oklch(98.82% 0.0055 230.57)', 100],
    ],
  },
  meadow: {
    // mint into lilac. Lightness 91%–94%.
    angle: 90,
    textSafe: 1,
    stops: [
      ['oklch(94.09% 0.0482 161.02)', 0],
      ['oklch(93.88% 0.0424 163.86)', 9.1],
      ['oklch(93.57% 0.0340 167.83)', 18.2],
      ['oklch(93.19% 0.0263 176.01)', 27.3],
      ['oklch(92.76% 0.0228 191.86)', 36.4],
      ['oklch(92.19% 0.0228 219.61)', 45.5],
      ['oklch(91.58% 0.0251 251.84)', 54.5],
      ['oklch(91.07% 0.0288 278.64)', 63.6],
      ['oklch(90.77% 0.0343 292.26)', 72.7],
      ['oklch(90.64% 0.0424 296.53)', 81.8],
      ['oklch(90.59% 0.0507 296.32)', 90.9],
      ['oklch(90.55% 0.0517 296.28)', 100],
    ],
  },
  shore: {
    // Electric Shore: soft indigo shifting into pale cyan. Lightness 57%–95% (D-055).
    angle: 135,
    textSafe: 0.55,
    stops: [['#595CFF', 0], ['#C6F8FF', 100]],
  },
  holo: {
    // Holographic Mist: pastel iris, frost and ice. Lightness 93%–96% (D-055).
    angle: 135,
    textSafe: 1,
    stops: [['#E0E7FF', 0], ['#F3E8FF', 50], ['#CFFAFE', 100]],
  },
  // Popular light blues (D-058): WebGradients' Saint Petersburg, Winter Neva and Happy Fisher.
  stpetersburg: {
    // Saint Petersburg (WebGradients): white into soft blue-grey. Lightness 85%–97.5%.
    angle: 135,
    textSafe: 1,
    stops: [['#f5f7fa', 0], ['#c3cfe2', 100]],
  },
  winterneva: {
    // Winter Neva (WebGradients): periwinkle into pale sky. Lightness 81%–91%.
    angle: 120,
    textSafe: 1,
    stops: [['#a1c4fd', 0], ['#c2e9fb', 100]],
  },
  happyfisher: {
    // Happy Fisher (WebGradients): aqua into clear blue. Lightness 72%–91%.
    angle: 120,
    textSafe: 0.9,
    stops: [['#89f7fe', 0], ['#66a6ff', 100]],
  },
  skywhite: {
    // Claude's (D-058): white running into Winter Neva's pale sky and periwinkle. Lightness 81%–100%.
    angle: 160,
    textSafe: 1,
    stops: [['#ffffff', 0], ['#e3f1fd', 40], ['#c2e9fb', 75], ['#a1c4fd', 100]],
  },
  parchment: {
    // Claude's (D-056): work-order paper in morning light: cream, apricot, a blush edge. Lightness 94%–97.5%.
    angle: 120,
    textSafe: 1,
    stops: [['oklch(97.5% 0.02 95)', 0], ['oklch(95% 0.035 75)', 45], ['oklch(94% 0.03 40)', 75], ['oklch(95.5% 0.02 350)', 100]],
  },
  glacier: {
    // Claude's (D-056): meltwater: near-white ice through pale cyan to periwinkle. Lightness 93%–98%.
    angle: 160,
    textSafe: 1,
    stops: [['oklch(98% 0.012 200)', 0], ['oklch(94.5% 0.035 215)', 40], ['oklch(93% 0.04 245)', 75], ['oklch(95% 0.03 285)', 100]],
  },
}

export const GRADIENTS = { dark: DARK, light: LIGHT }

export const css = (mode, name) => {
  const g = GRADIENTS[mode][name]
  return `linear-gradient(${g.angle}deg in oklch, ${g.stops.map(([c, p]) => `${c} ${p}%`).join(', ')})`
}
