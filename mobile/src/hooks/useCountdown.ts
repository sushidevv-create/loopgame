import { useEffect, useState } from 'react';
import { formatCountdown, msToRoundEnd } from '../lib/geo';

/** "HH:MM:SS" until the daily round ends at midnight UTC, ticking every second. */
export function useRoundCountdown(): string {
  const [left, setLeft] = useState(msToRoundEnd());
  useEffect(() => {
    const id = setInterval(() => setLeft(msToRoundEnd()), 1000);
    return () => clearInterval(id);
  }, []);
  return formatCountdown(left);
}
