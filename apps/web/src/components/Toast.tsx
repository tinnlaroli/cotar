import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { messageOf } from '../lib/api.ts';
import { hideToast, showToast, useToast, type ToastData } from '../lib/toast.ts';

const VISIBLE_MS = 7000;

export function Toast() {
  const toast = useToast();
  // La región existe siempre: así el lector de pantalla anuncia lo que entra en ella.
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-24 z-30 mx-auto max-w-md">
      {toast && <ToastCard key={toast.id} toast={toast} />}
    </div>
  );
}

function ToastCard({ toast }: { toast: ToastData }) {
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (held || busy || toast.label) return;
    const timer = setTimeout(() => hideToast(toast.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast.id, held, busy]);
  const undo = async () => {
    setBusy(true);
    try {
      await toast.undo!();
      hideToast(toast.id);
    } catch (err) {
      showToast(messageOf(err));
    }
  };
  return (
    <div className="tray-in pointer-events-auto flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-ink py-1 pr-2 pl-4 text-white shadow-lg"
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <p className="min-w-0 font-medium break-words">{toast.message}</p>
      {toast.undo && (
        <button type="button" disabled={busy} onClick={() => void undo()}
          className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 font-semibold underline underline-offset-4 focus-visible:outline-white"><Undo2 />{toast.label ?? 'Deshacer'}</button>
      )}
    </div>
  );
}
