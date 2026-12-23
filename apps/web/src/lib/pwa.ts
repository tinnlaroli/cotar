import { useSyncExternalStore } from 'react';
import { showOffer } from './toast.ts';

interface InstallEvent extends Event { prompt: () => Promise<unknown> }
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
const setInstall = (event: InstallEvent | null) => { installEvent = event; for (const l of listeners) l(); };

/** `prompt`: el navegador permite instalar con un botón. `ios`: solo se puede desde el menú de Safari. */
export function useInstall() {
  const event = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => installEvent);
  const installed = matchMedia('(display-mode: standalone)').matches;
  return {
    prompt: event && (async () => { await event.prompt(); setInstall(null); }),
    ios: !installed && /iphone|ipad/i.test(navigator.userAgent),
  };
}

export function startPwa() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setInstall(e as InstallEvent); });
  window.addEventListener('appinstalled', () => setInstall(null));
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('/sw.js').then((reg) => {
    const offer = () => {
      const { waiting } = reg;
      // Sin controlador es la primera visita: no hay versión anterior que reemplazar.
      if (!waiting || !navigator.serviceWorker.controller) return;
      showOffer('Hay una versión nueva de Cotar.', 'Actualizar', async () => {
        navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        waiting.postMessage('update');
      });
    };
    offer();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
    // Instalada puede pasar días abierta: se revisa cada vez que vuelve a la vista.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}); // Sin service worker la app funciona igual, solo que con señal.
}
