import { Platform, type TextStyle } from 'react-native';

export const C = {
  bg: '#0B0C0E',
  panel: '#16181B',
  /** Raised control on a panel (round icon buttons, selected pills). */
  raised: '#1E2125',
  overlay: 'rgba(22,24,27,0.94)',
  border: '#26292E',
  borderStrong: '#3A3E45',
  divider: '#1F2226',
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
  /** Neutral fill for ordinary buttons and selected chips. Lime is kept for Record/Start, territory and live status. */
  action: '#F2F4F7',
  actionInk: '#0E1116',
  /** Tint laid over the blur on floating bars, and their hairline edge. */
  glass: 'rgba(30,32,36,0.86)',
  glassEdge: 'rgba(255,255,255,0.10)',
};

/** Apple's system font (SF Pro on iPhone and Mac); each platform's own system font elsewhere. */
const SYSTEM = Platform.OS === 'web' ? "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif" : undefined;

/** Font styles: spread into a style, e.g. `{ ...F.bodySemi, fontSize: 17 }`. */
export const F = {
  display: { fontFamily: SYSTEM, fontWeight: '800', letterSpacing: -0.4 },
  displayMedium: { fontFamily: SYSTEM, fontWeight: '600' },
  body: { fontFamily: SYSTEM, fontWeight: '400' },
  bodyMedium: { fontFamily: SYSTEM, fontWeight: '500' },
  bodySemi: { fontFamily: SYSTEM, fontWeight: '600' },
  bodyBold: { fontFamily: SYSTEM, fontWeight: '700' },
} as const satisfies Record<string, TextStyle>;

/** Type sizes: 17 body (Apple's default), 13 labels. */
export const T = { body: 17, label: 13, small: 13 };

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
