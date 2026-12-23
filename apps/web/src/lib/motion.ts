import { flushSync } from 'react-dom';

type Direction = 'forward' | 'back' | 'none';

/** index.css usa data-nav para nombrar los elementos que viajan y decidir hacia dónde se mueve la página. */
export const setDirection = (direction: Direction) => { document.documentElement.dataset.nav = direction; };

/** Debe llamarse antes de crear el router, para fijar la dirección antes de que él reaccione. */
export function trackHistoryDirection() {
  const index = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;
  let current = index();
  window.addEventListener('popstate', (e) => {
    const next = index();
    // El gesto de volver en iPhone ya trae su propia animación: no se anima dos veces.
    setDirection(e.hasUAVisualTransition ? 'none' : next < current ? 'back' : 'forward');
    current = next;
  });
  return () => { current = index(); };
}

/** Cambio dentro de la misma pantalla (abrir una foto): lo que comparte nombre se transforma. */
export function morph(update: () => void) {
  delete document.documentElement.dataset.nav;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return flushSync(update);
  // Se rechaza si la pestaña está oculta; el cambio de estado ocurre igual.
  document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
}
