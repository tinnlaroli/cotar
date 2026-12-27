import { useEffect, useRef, useState } from 'react';
import { calm } from '../lib/celebrate.ts';

const MS = 700;

/** Un número que llega contando hasta su valor. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(() => (calm() ? value : 0));
  const current = useRef(shown);
  current.current = shown;
  useEffect(() => {
    if (calm()) return setShown(value);
    const from = current.current;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, now - start) / MS);
      setShown(Math.round(from + (value - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    // Con la pestaña oculta no hay cuadros: el valor final no puede depender de ellos.
    const timer = setTimeout(() => setShown(value), MS + 100);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [value]);
  return <><span aria-hidden="true">{format(shown)}</span><span className="sr-only">{format(value)}</span></>;
}
