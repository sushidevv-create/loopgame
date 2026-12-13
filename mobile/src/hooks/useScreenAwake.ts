import { useKeepAwake } from 'expo-keep-awake';

/** Keeps the screen on while mounted (native always works). See useScreenAwake.web.ts. */
export function useScreenAwake(): { ok: boolean | null; retry: () => void } {
  useKeepAwake();
  return { ok: true, retry: () => {} };
}
