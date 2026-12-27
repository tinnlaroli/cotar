import { useLayoutEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { CloudOff, Ellipsis, RotateCw, X } from 'lucide-react';
import { messageOf } from '../lib/api.ts';
import { IconButton, type LucideIcon } from './icons.tsx';

const EXIT_MS = 300; // Igual que la salida de .sheet en index.css.

/** Posición en una lista, para que sus elementos entren escalonados. */
export const order = (i: number) => ({ '--i': Math.min(i, 11) }) as CSSProperties;

/**
 * <dialog> nativo: el navegador se encarga del foco, de Escape y del fondo inerte.
 * `morph`: la animación la hace una View Transition, no el panel.
 */
export function BottomSheet({ open, onClose, onClosed, title, morph = false, children }: {
  open: boolean; onClose: () => void; onClosed?: () => void; title: string; morph?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const drag = useRef<{ y: number; at: number } | null>(null);
  // El contenido sigue montado mientras el panel sale; si no, se vería vacío al cerrarse.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (open) {
      if (!dialog.open) dialog.showModal();
      // showModal enfoca lo primero que encuentra ("Cerrar"); los formularios marcan su primer campo.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
      return;
    }
    if (dialog.open) dialog.close();
    if (!mounted) return;
    const timer = setTimeout(() => { setMounted(false); onClosed?.(); }, morph ? 0 : EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  const move = (e: PointerEvent) => {
    if (drag.current) ref.current!.style.translate = `0 ${Math.max(0, e.clientY - drag.current.y)}px`;
  };
  const release = (e: PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    const dialog = ref.current!;
    dialog.style.translate = '';
    dialog.style.transition = '';
    const distance = e.clientY - start.y;
    if (distance > 120 || (distance > 30 && distance / (e.timeStamp - start.at) > 0.5)) onClose();
  };
  return (
    <dialog ref={ref} aria-labelledby={titleId}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } }}
      onClose={(e) => { if (open && e.target === e.currentTarget) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`${morph ? 'sheet-morph' : 'sheet'} mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-t-3xl bg-surface text-ink sm:mb-auto sm:rounded-3xl`}>
      {(open || (mounted && !morph)) && (
        <div className="p-5 pt-0 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 sm:pt-0">
          <div className="-mx-5 mb-2 touch-none px-5 pt-3 sm:-mx-6 sm:px-6 sm:pt-5"
            onPointerDown={(e) => {
              if ((e.target as Element).closest('button')) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { y: e.clientY, at: e.timeStamp };
              ref.current!.style.transition = 'none';
            }}
            onPointerMove={move} onPointerUp={release} onPointerCancel={release}>
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-subtle sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4">
              <h2 id={titleId} className="pt-2 text-xl">{title}</h2>
              <IconButton icon={X} label="Cerrar" onClick={onClose} className="-mr-1 bg-canvas" />
            </div>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function EmptyState({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="rise rounded-2xl border border-dashed border-muted/50 px-6 py-10 text-center">
      <span className="badge-in draw mx-auto mb-4 grid size-20 place-items-center rounded-full bg-brand text-white"><Icon className="size-9" /></span>
      <h2 className="text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-muted">{body}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="rise rounded-2xl border border-subtle bg-surface px-6 py-10 text-center">
      <CloudOff className="mx-auto mb-3 size-9 text-muted" />
      <h2 className="text-xl">No pudimos cargar esto</h2>
      <p className="mt-2 text-muted">{messageOf(error)}</p>
      <button type="button" className="btn btn-primary mt-6" onClick={onRetry}><RotateCw />Reintentar</button>
    </div>
  );
}

export const FormError = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="nudge mb-3 rounded-xl bg-before p-3 font-medium text-ink">{messageOf(error)}</p> : null;

/** Aparece al terminar de cargar; si ya estaba en caché, se muestra sin parpadeo. */
export function Photo({ src, alt, className = '', fallback }: { src: string | null; alt: string; className?: string; fallback?: ReactNode }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  if (!src) return <span className={`grid size-full place-items-center bg-subtle/60 text-muted ${className}`} aria-hidden="true">{fallback}</span>;
  const ready = loaded === src;
  return (
    <span className={`block size-full overflow-hidden ${ready ? 'bg-subtle' : 'skeleton'}`}>
      <img src={src} alt={alt} loading="lazy" decoding="async"
        ref={(img) => { if (img?.complete && img.naturalWidth && !ready) setLoaded(src); }}
        onLoad={() => setLoaded(src)} onError={() => setLoaded(src)}
        className={`size-full object-cover transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'} ${className}`} />
    </span>
  );
}

/** Barra que avanza sin saltos. `value` de 0 a 1. */
export const Progress = ({ value, className = '' }: { value: number; className?: string }) => (
  <div className={`overflow-hidden bg-subtle ${className}`} aria-hidden="true">
    <div className="progress h-full origin-left bg-brand" style={{ scale: `${value} 1` }} />
  </div>
);

/** `onBrand`: sobre relleno verde, el trazo es blanco. */
export const Check = ({ onBrand = false }: { onBrand?: boolean }) => (
  <svg viewBox="0 0 16 16" className={`check ${onBrand ? 'check-on-brand' : ''} inline-block size-4 align-[-0.2em]`} aria-hidden="true">
    <path d="M3 8.5 6.5 12 13 4.5" pathLength={1} />
  </svg>
);

export const MenuButton = ({ label, onClick }: { label: string; onClick: () => void }) => <IconButton icon={Ellipsis} label={label} onClick={onClick} />;
