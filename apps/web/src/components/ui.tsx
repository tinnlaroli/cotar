import { useEffect, useId, useRef, type ReactNode } from 'react';
import { messageOf } from '../lib/api.ts';

/** <dialog> nativo: el navegador se encarga del foco, de Escape y del fondo inerte. */
export function BottomSheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!open) return dialog.close();
    dialog.showModal();
    // showModal enfoca lo primero que encuentra ("Cerrar"); los formularios marcan su primer campo.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface text-ink sm:mb-auto sm:rounded-3xl">
      {open && (
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="pt-2 text-xl">{title}</h2>
            <button type="button" className="btn-text shrink-0" onClick={() => ref.current?.close()}>Cerrar</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-muted/50 px-6 py-12 text-center">
      <h2 className="text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-muted">{body}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-subtle bg-surface px-6 py-10 text-center">
      <h2 className="text-xl">No pudimos cargar esto</h2>
      <p className="mt-2 text-muted">{messageOf(error)}</p>
      <button type="button" className="btn btn-primary mt-6" onClick={onRetry}>Reintentar</button>
    </div>
  );
}

export const FormError = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="mb-3 rounded-xl bg-before p-3 font-medium text-ink">{messageOf(error)}</p> : null;

export function Photo({ src, alt, className = '' }: { src: string | null; alt: string; className?: string }) {
  return src
    ? <img src={src} alt={alt} loading="lazy" decoding="async" className={`size-full bg-subtle object-cover ${className}`} />
    : <div className={`size-full bg-subtle/60 ${className}`} aria-hidden="true" />;
}
