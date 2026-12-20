// Web: the Light / Dark / Automatic choice lives in this browser; switching reloads the page.
export type AppearancePref = 'auto' | 'light' | 'dark';
const KEY = 'loop.appearance';

export function readAppearancePref(): AppearancePref {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function systemScheme(): 'light' | 'dark' {
  try {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Saves the choice and reloads the page so every screen picks up the new colours. Returns true. */
export function saveAppearancePref(pref: AppearancePref): boolean {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    // private mode: still switch for this visit
  }
  if (typeof window !== 'undefined') window.location.reload();
  return true;
}
