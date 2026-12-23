import type { Photo } from '@cotar/shared';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { formatDateTime, SOURCE_LABEL } from '../../lib/format.ts';
import { clampView, FIT, resist, swipeStep, zoomAt, type View } from './gestures.ts';

interface Gesture { x: number; y: number; at: number; axis: 'x' | 'y' | 'pan' | null; from: View }

/** Pantalla completa: deslizar cambia de foto, pellizcar o tocar dos veces amplía y bajar cierra. */
export function PhotoViewer({ photos, index, total, onIndex, onClose, actions }: {
  photos: Photo[]; index: number; total: number; onIndex: (index: number) => void; onClose: () => void; actions: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  const view = useRef<View>(FIT);
  const photo = photos[index]!;
  const [hasPrev, hasNext] = [index > 0, index < photos.length - 1];

  useLayoutEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => { view.current = FIT; }, [photo.id]);

  const box = () => ({ w: active.current!.offsetWidth, h: active.current!.offsetHeight });
  // Los gestos mueven el DOM directo: pasar cada movimiento por React se nota en teléfonos modestos.
  const apply = (next: View, smooth: boolean) => {
    view.current = next;
    const el = active.current!;
    el.style.transition = smooth ? '' : 'none';
    el.style.transform = next.scale === 1 ? '' : `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
  };
  const drag = (x: number, y: number, smooth: boolean) => {
    const el = track.current!;
    el.style.transition = smooth ? '' : 'none';
    el.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  };
  const go = (step: -1 | 1) => {
    if (step === 1 ? !hasNext : !hasPrev) return;
    apply(FIT, true);
    onIndex(index + step);
  };
  /** Punto medido desde el centro de la foto. */
  const local = (x: number, y: number) => {
    const r = track.current!.parentElement!.getBoundingClientRect();
    return [x - r.left - r.width / 2, y - r.top - r.height / 2] as const;
  };
  const spread = () => {
    const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const down = (e: PointerEvent) => {
    if (e.button || (e.target as Element).closest('button') || pointers.current.size === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      pinch.current = { distance: spread().distance, scale: view.current.scale };
      gesture.current = null;
      drag(0, 0, true);
    } else {
      gesture.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, axis: view.current.scale > 1 ? 'pan' : null, from: view.current };
    }
  };
  const move = (e: PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current) {
      const now = spread();
      const [px, py] = local(now.x, now.y);
      return apply(zoomAt(view.current, pinch.current.scale * (now.distance / pinch.current.distance), px, py, box()), false);
    }
    const g = gesture.current;
    if (!g) return;
    const [dx, dy] = [e.clientX - g.x, e.clientY - g.y];
    if (g.axis === 'pan') return apply(clampView({ ...g.from, x: g.from.x + dx, y: g.from.y + dy }, box()), false);
    if (!g.axis && Math.hypot(dx, dy) > 8) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (g.axis === 'x') drag(resist(dx, hasPrev, hasNext), 0, false);
    if (g.axis === 'y') drag(0, Math.max(0, dy), false);
  };
  const up = (e: PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pinch.current) {
      // El dedo que queda no debe arrastrar la foto de golpe: empieza un gesto nuevo.
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const [dx, dy, ms] = [e.clientX - g.x, e.clientY - g.y, e.timeStamp - g.at];
    drag(0, 0, true);
    if (e.type === 'pointercancel') return;
    if (g.axis === 'x') {
      const step = swipeStep(dx, ms, track.current!.offsetWidth, hasPrev, hasNext);
      if (step) go(step);
    } else if (g.axis === 'y') {
      if (dy > 120 || (dy > 40 && dy / ms > 0.5)) onClose();
    } else if (Math.hypot(dx, dy) < 8) {
      const tap = lastTap.current;
      if (e.timeStamp - tap.at < 300 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) {
        const [px, py] = local(e.clientX, e.clientY);
        apply(view.current.scale > 1 ? FIT : zoomAt(FIT, 2.5, px, py, box()), true);
        lastTap.current = { at: 0, x: 0, y: 0 };
      } else lastTap.current = { at: e.timeStamp, x: e.clientX, y: e.clientY };
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };

  const arrow = 'press absolute top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-surface text-2xl text-ink disabled:opacity-0 max-sm:sr-only';
  return (
    <dialog ref={dialog} aria-label="Foto" onKeyDown={key} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="viewer m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-ink text-white">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <p className="tabular font-medium" role="status">{index + 1} de {total}</p>
          <button type="button" className="press min-h-11 rounded-xl px-3 font-semibold focus-visible:outline-white" onClick={onClose}>Cerrar</button>
        </div>
        <div className="relative min-h-0 flex-1 touch-none overflow-hidden select-none"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <button type="button" aria-label="Foto anterior" className={`${arrow} left-4`} disabled={!hasPrev} onClick={() => go(-1)}>‹</button>
          <button type="button" aria-label="Foto siguiente" className={`${arrow} right-4`} disabled={!hasNext} onClick={() => go(1)}>›</button>
          <div ref={track} className="viewer-track absolute inset-0" style={{ translate: `${-index * 100}% 0` }}>
            {/* Solo la visible y sus vecinas: 300 fotos grandes a la vez agotan la memoria. */}
            {photos.slice(Math.max(0, index - 1), index + 2).map((p) => {
              const i = photos.indexOf(p);
              return (
                <div key={p.id} aria-hidden={i !== index} className="viewer-slide absolute inset-0 grid place-items-center px-1" style={{ left: `${i * 100}%`, right: `${-i * 100}%` }}>
                  <div ref={i === index ? active : undefined} className="viewer-photo relative overflow-hidden rounded-lg"
                    style={{ aspectRatio: `${p.width} / ${p.height}`, width: `min(100cqw, ${(100 * p.width) / p.height}cqh)`, viewTransitionName: i === index ? 'photo' : undefined }}>
                    <Sharp photo={p} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mx-auto w-full max-w-2xl px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div key={photo.id} className="swap">
            {photo.caption && <p className="max-h-24 overflow-y-auto font-medium break-words">{photo.caption}</p>}
            <p className="tabular text-sm text-white/75">
              {formatDateTime(photo.takenAt)} · {SOURCE_LABEL[photo.takenAtSource]}{photo.isPrivate && ' · Privada'}
            </p>
            <p className="tabular text-sm text-white/75">✓ {photo.isOriginal ? 'Respaldada' : 'Respaldada en tamaño reducido'} el {formatDateTime(photo.uploadedAt)}</p>
          </div>
          <div className="mt-3 flex gap-2">{actions}</div>
        </div>
      </div>
    </dialog>
  );
}

/** La miniatura ya está en caché: se ve de inmediato mientras llega la grande. */
function Sharp({ photo: p }: { photo: Photo }) {
  const [sharp, setSharp] = useState(false);
  return (
    <>
      <img src={p.thumbUrl} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
      <img src={p.viewUrl} alt={p.caption || 'Foto de la obra'} draggable={false} onLoad={() => setSharp(true)}
        className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${sharp ? 'opacity-100' : 'opacity-0'}`} />
    </>
  );
}
