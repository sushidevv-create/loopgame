import { useEffect, useState } from 'react';

const QUERY = '(prefers-reduced-transparency: reduce)';

/** True when the browser asks for less transparency. Glass bars turn solid then. */
export function useReduceTransparency(): boolean {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return;
    const update = () => setOn(mq.matches);
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return on;
}
