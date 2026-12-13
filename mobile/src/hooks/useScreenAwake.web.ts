import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Keeps the screen on in the browser (Screen Wake Lock API). Browsers drop the lock
 * when the page is hidden, so it is taken again when the page comes back.
 * `ok === false` means the browser refused: the ride screen then asks the rider to
 * tap "Keep screen on" (some browsers only allow it from a tap) or to turn off auto-lock.
 */
export function useScreenAwake(): { ok: boolean | null; retry: () => void } {
  const [ok, setOk] = useState<boolean | null>(null);
  const sentinel = useRef<WakeLockSentinel | null>(null);
  const alive = useRef(true);

  const acquire = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      setOk(false);
      return;
    }
    try {
      const s = await navigator.wakeLock.request('screen');
      if (!alive.current) {
        s.release().catch(() => {});
        return;
      }
      sentinel.current = s;
      setOk(true);
    } catch {
      setOk(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(acquire, 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
      sentinel.current?.release().catch(() => {});
      sentinel.current = null;
    };
  }, [acquire]);

  return { ok, retry: acquire };
}
