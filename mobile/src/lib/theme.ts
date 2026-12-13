export const C = {
  bg: '#0E1116',
  panel: '#151922',
  overlay: 'rgba(14,17,22,0.92)',
  border: '#262C36',
  divider: '#1F2530',
  text: '#F2F4F7',
  textSoft: '#D0D5DD',
  muted: '#9BA3AF',
  accent: '#C6F432',
  accentInk: '#0E1116',
  accentSoft: 'rgba(198,244,50,0.10)',
  accentBorder: 'rgba(198,244,50,0.45)',
  toastBg: '#1A2010',
  toastBorder: '#4A5A1A',
  danger: '#FF6B6B',
  neutralAvatar: '#3A414D',
};

export const F = {
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
};

/** Territory colours riders can pick. */
export const PALETTE = [
  { hex: '#C6F432', name: 'Lime' },
  { hex: '#FF8A4C', name: 'Orange' },
  { hex: '#5AA9FF', name: 'Blue' },
  { hex: '#A78BFA', name: 'Violet' },
  { hex: '#F472B6', name: 'Pink' },
  { hex: '#2DD4BF', name: 'Teal' },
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
