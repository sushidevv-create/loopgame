// LOOP's look: an orienteering map. Paper and contour ink, with the course printed in magenta:
// your trail, the start triangle and the finish circle. Built to read in bright sunlight.
export const C = {
  bg: '#EEF1EA', // map paper (cool, slightly green — not cream)
  panel: '#F8FAF6', // the sheet laid over the map
  overlay: 'rgba(248,250,246,0.95)',
  border: '#CDD3C8',
  divider: '#DCE1D6',
  text: '#1F2A37', // contour ink
  textSoft: '#3D4A59',
  muted: '#5B6876',
  accent: '#C2187A', // course magenta: your trail, your rank, the main action
  accentInk: '#FFFFFF',
  accentSoft: 'rgba(194,24,122,0.08)',
  accentBorder: 'rgba(194,24,122,0.45)',
  water: '#2F7FC1', // information
  warn: '#B04A12',
  warnBg: '#FBEADC',
  warnBorder: '#E9B48E',
  toastBg: '#FFFFFF',
  toastBorder: 'rgba(194,24,122,0.45)',
  danger: '#B42318',
  neutralAvatar: '#C9D0C4',
};

export const F = {
  display: 'BarlowSemiCondensed_700Bold', // race-bib numbers and headings
  displayMedium: 'BarlowSemiCondensed_600SemiBold',
  body: 'AtkinsonHyperlegible_400Regular', // made to be read at a glance
  bodyMedium: 'AtkinsonHyperlegible_400Regular',
  bodySemi: 'AtkinsonHyperlegible_700Bold',
  bodyBold: 'AtkinsonHyperlegible_700Bold',
};

/** Territory colours riders can pick: strong inks that read on the paper map, none close to the course magenta. */
export const PALETTE = [
  { hex: '#2E8B3A', name: 'Fern' },
  { hex: '#E2621B', name: 'Orange' },
  { hex: '#2D6CDF', name: 'Blue' },
  { hex: '#7B4FD6', name: 'Violet' },
  { hex: '#0E9A8D', name: 'Teal' },
  { hex: '#C4960A', name: 'Ochre' },
];

/** Points for the daily top 10 (must match close_round in the database). */
export const POINTS = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10];

/** Game rules shown in the app (must match RULES in the capture engine). */
export const GAME = {
  minLoopLenM: 400,
  maxAreaKm2: 3,
  /** Average hexagon area per game (H3 res 10 for bike, res 11 for On foot). */
  hexAreaKm2: { bike: 0.0150, foot: 0.00215 },
};
