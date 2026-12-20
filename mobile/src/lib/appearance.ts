// Where the Light / Dark / Automatic choice is kept on the phone. Read synchronously at startup,
// because the colours are fixed when the app loads (the web version is appearance.web.ts).
import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

export type AppearancePref = 'auto' | 'light' | 'dark';
const KEY = 'loop.appearance';

export function readAppearancePref(): AppearancePref {
  try {
    const v = SecureStore.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function systemScheme(): 'light' | 'dark' {
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
}

/** Saves the choice. Returns false: the app has to be reopened to switch on a phone. */
export function saveAppearancePref(pref: AppearancePref): boolean {
  try {
    SecureStore.setItem(KEY, pref);
  } catch {
    // keep going: it just won't be remembered
  }
  return false;
}
