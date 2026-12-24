import { Platform, type TextStyle } from 'react-native';

import { readAppearancePref, systemScheme } from './appearance';

const DARK = {
  bg: '#0B0C0E',
  panel: '#16181B',
  /** Raised control on a panel (round icon buttons, selected pills). */
  raised: '#1E2125',
  overlay: 'rgba(22,24,27,0.94)',
  border: '#26292E',
  borderStrong: '#3A3E45',
  /** Outline of quiet (secondary) buttons. */
  quietBorder: '#3A414D',
  divider: '#1F2226',
  text: '#F2F4F7',
  textSoft: '#D0D5DD',
  muted: '#9BA3AF',
  accent: '#C6F432',
  accentInk: '#0E1116',
  /** Lime used as text or a thin icon: readable on this background. */
  accentText: '#C6F432',
  accentSoft: 'rgba(198,244,50,0.10)',
  accentBorder: 'rgba(198,244,50,0.45)',
  toastBg: '#1A2010',
  toastBorder: '#4A5A1A',
  toastDetail: '#C9D1B8',
  danger: '#FF6B6B',
  dangerInk: '#0E1116',
  /** Warnings (weak GPS, offline, location off). */
  warn: '#FF8A4C',
  warnInk: '#0E1116',
  warnBg: '#2A1A12',
  warnBorder: '#6B3A1E',
  neutralAvatar: '#3A414D',
  /** Neutral fill for ordinary buttons and selected chips. Lime is kept for Record/Start, territory and live status. */
  action: '#F2F4F7',
  actionInk: '#0E1116',
  /** Tint laid over the blur on floating bars, and their hairline edge. */
  glass: 'rgba(30,32,36,0.86)',
  glassEdge: 'rgba(255,255,255,0.10)',
  tabOn: '#24272C',
  track: '#2A2D32',
  /** Small walk maps on cards. */
  thumbBg: '#111316',
  thumbGrid: '#30353C',
  /** Under a walk's line on maps, so the line reads on any background. */
  routeCasing: '#0E1116',
  /** Thin edge on lime buttons (light mode needs it to stand off the page). */
  accentEdge: '#C6F432',
  /** Behind sheets and the celebration. */
  scrim: 'rgba(0,0,0,0.6)',
  veil: 'rgba(14,17,22,0.88)',
  mapButton: 'rgba(14,17,22,0.85)',
};

const LIGHT: typeof DARK = {
  bg: '#F4F5F7',
  panel: '#FFFFFF',
  raised: '#F1F2F4',
  overlay: 'rgba(255,255,255,0.96)',
  border: '#E3E5E9',
  borderStrong: '#D5D8DD',
  quietBorder: '#C5C9D0',
  divider: '#ECEEF1',
  text: '#0E1116',
  textSoft: '#3A414B',
  muted: '#5F6672',
  accent: '#C6F432',
  accentInk: '#0E1116',
  accentText: '#4B6B00',
  accentSoft: 'rgba(198,244,50,0.22)',
  accentBorder: 'rgba(110,150,0,0.55)',
  toastBg: '#F3FBD9',
  toastBorder: '#C6E17A',
  toastDetail: '#4B5320',
  danger: '#C0262D',
  dangerInk: '#FFFFFF',
  warn: '#994000',
  warnInk: '#FFFFFF',
  warnBg: '#FFF1E8',
  warnBorder: '#F5C6A5',
  neutralAvatar: '#C5C9D0',
  action: '#0E1116',
  actionInk: '#FFFFFF',
  glass: 'rgba(255,255,255,0.86)',
  glassEdge: 'rgba(14,17,22,0.08)',
  tabOn: '#FFFFFF',
  track: '#E7E9EC',
  thumbBg: '#EEF0F2',
  thumbGrid: '#DDE0E4',
  routeCasing: '#FFFFFF',
  accentEdge: '#4B6B00',
  scrim: 'rgba(14,17,22,0.4)',
  veil: 'rgba(244,245,247,0.92)',
  mapButton: 'rgba(255,255,255,0.92)',
};

/** Light / Dark / Automatic, as chosen in You → Stats. Fixed for this launch of the app. */
export const APPEARANCE = readAppearancePref();
export const SCHEME: 'light' | 'dark' = APPEARANCE === 'auto' ? systemScheme() : APPEARANCE;
export const C = SCHEME === 'light' ? LIGHT : DARK;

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

/** Pressed feedback: buttons sink a little the moment a finger lands. Big surfaces (cards) sink less. */
export const PRESSED = { transform: [{ scale: 0.97 }] } as const;
export const PRESSED_CARD = { transform: [{ scale: 0.985 }], opacity: 0.92 } as const;

/** The type scale (size / line height). */
export const TYPE = {
  result: { fontSize: 48, lineHeight: 54, ...F.bodyBold, letterSpacing: -1 },
  welcome: { fontSize: 34, lineHeight: 40, ...F.bodyBold, letterSpacing: -0.6 },
  title: { fontSize: 32, lineHeight: 38, ...F.bodyBold, letterSpacing: -0.6 },
  metric: { fontSize: 28, lineHeight: 34, ...F.bodyBold, fontVariant: ['tabular-nums'] },
  section: { fontSize: 22, lineHeight: 28, ...F.bodyBold, letterSpacing: -0.3 },
  body: { fontSize: 17, lineHeight: 22, ...F.body },
  support: { fontSize: 15, lineHeight: 20, ...F.body },
  label: { fontSize: 13, lineHeight: 18, ...F.body },
} as const satisfies Record<string, TextStyle>;

/** Territory colours riders can pick. */
export const PALETTE = [
  { hex: '#C6F432', name: 'Lime' },
  { hex: '#FF8A4C', name: 'Orange' },
  { hex: '#5AA9FF', name: 'Blue' },
  { hex: '#A78BFA', name: 'Violet' },
  { hex: '#F472B6', name: 'Pink' },
  { hex: '#2DD4BF', name: 'Teal' },
];

/** Each territory colour's darker partner, for lines and text on the light theme. */
const ROUTE_LIGHT: Record<string, string> = {
  '#C6F432': '#4B6B00',
  '#FF8A4C': '#A8430C',
  '#5AA9FF': '#235E9E',
  '#A78BFA': '#6440A5',
  '#F472B6': '#A32761',
  '#2DD4BF': '#006C65',
};

/** A player's colour as a line or text: the bright colour on dark, its darker partner on light. */
export function routeColor(fill: string | null | undefined): string {
  const f = (fill ?? PALETTE[0].hex).toUpperCase();
  return SCHEME === 'light' ? (ROUTE_LIGHT[f] ?? f) : f;
}

/** The colour's name, for screen readers and the colour picker. */
export const colourName = (hex: string) => PALETTE.find((p) => p.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'Custom';

/** Points for the daily top 10 (must match close_round in the database). */
export const POINTS = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10];

/** Game rules shown in the app (must match RULES in the capture engine). */
export const GAME = {
  minLoopLenM: 400,
  maxAreaKm2: 3,
  /** Average hexagon area per game (H3 res 10 for bike, res 11 for On foot). */
  hexAreaKm2: { bike: 0.0150, foot: 0.00215 },
};
