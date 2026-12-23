import { useEffect, useState } from 'react';
import { LOGO_AFTER, LOGO_BEFORE } from './Logo.tsx';

const RING = LOGO_BEFORE + LOGO_AFTER;

/** El deslizador recorre la C y convierte el "antes" en "después". Movimiento en index.css. */
export function Loader({ label = 'Cargando', full = false, local = false }: {
  label?: string; full?: boolean;
  /** Trabajo en el propio teléfono: no culpar al servidor si tarda. */
  local?: boolean;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className={`skeleton-in grid place-items-center gap-5 ${full ? 'min-h-dvh' : 'py-16'}`}>
      <div className="loader" aria-hidden="true">
        <div className="loader-spin">
          <svg viewBox="0 0 256 256" className="fill-before"><path d={RING} /></svg>
          <svg viewBox="0 0 256 256" className="loader-after fill-brand"><path d={RING} /></svg>
        </div>
        <span className="loader-handle" />
      </div>
      <p className="text-center text-sm font-medium text-muted">
        {slow && !local ? 'Esto puede tardar hasta un minuto si Cotar estaba en reposo.' : label}
      </p>
    </div>
  );
}
