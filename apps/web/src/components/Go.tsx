import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { setDirection } from '../lib/motion.ts';

/** Enlace interno: anima la página y adelanta sus datos en cuanto se insinúa el toque. */
export function Go({ to, back = false, prefetch, state, className, children }: {
  to: string; back?: boolean; prefetch?: () => void; state?: unknown; className?: string; children: ReactNode;
}) {
  return (
    <Link to={to} state={state} viewTransition className={className}
      onClick={() => setDirection(back ? 'back' : 'forward')}
      onPointerEnter={prefetch} onPointerDown={prefetch} onFocus={prefetch}>{children}</Link>
  );
}
