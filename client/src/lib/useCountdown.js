import { useCallback, useEffect, useState } from 'react';

/** Seconds left until `start(seconds)` runs out; used for the 60-second "Resend code" wait. */
export function useCountdown(initialSeconds = 0) {
  const [endsAt, setEndsAt] = useState(() => (initialSeconds > 0 ? Date.now() + initialSeconds * 1000 : 0));
  const [left, setLeft] = useState(initialSeconds > 0 ? initialSeconds : 0);

  useEffect(() => {
    if (!endsAt) return undefined;
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const start = useCallback((seconds) => setEndsAt(Date.now() + seconds * 1000), []);
  return [left, start];
}

/** 75 -> "1:15" */
export const formatSeconds = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
