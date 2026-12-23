import type { PhotoType } from '@cotar/shared';
import { useState } from 'react';
import { formatDateTime, TYPE_LABEL } from '../../lib/format.ts';

export interface SliderPhoto { id: string; type: PhotoType; takenAt: string; width: number; height: number; thumbUrl: string; viewUrl: string }

const ratio = (p: SliderPhoto) => p.width / p.height;

/**
 * El control es un <input type="range"> invisible sobre las fotos: dedo, teclado y lector de
 * pantalla funcionan sin código propio. Las dos fotos usan el marco de la primera.
 */
export function BeforeAfterSlider({ before, after, title }: { before: SliderPhoto; after: SliderPhoto; title?: string | null }) {
  const [value, setValue] = useState(50);
  const [whole, setWhole] = useState(false);
  const differs = Math.abs(ratio(before) / ratio(after) - 1) > 0.1;
  const tag = 'pointer-events-none absolute top-3 rounded-lg px-2.5 py-1 text-sm font-semibold text-ink transition-opacity duration-200';
  return (
    <figure>
      {whole ? (
        <div className="rise grid grid-cols-2 items-start gap-2">
          {[before, after].map((p, i) => (
            <div key={p.id}>
              <img src={p.viewUrl} alt={i ? 'Después' : 'Antes'} style={{ aspectRatio: ratio(p) }} className="w-full rounded-xl bg-subtle" />
              <p className="mt-1 text-sm font-semibold">{i ? 'Después' : 'Antes'}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="slider relative mx-auto touch-pan-y overflow-hidden rounded-2xl bg-subtle select-none"
          style={{ aspectRatio: ratio(before), maxWidth: `calc(max(15rem, 100dvh - 19rem) * ${ratio(before)})` }}>
          <Layer photo={after} />
          <div className="slider-before absolute inset-0" style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}><Layer photo={before} /></div>
          <span className={`${tag} left-3 bg-before`} style={{ opacity: value > 22 ? 1 : 0 }}>Antes</span>
          <span className={`${tag} right-3 bg-surface`} style={{ opacity: value < 78 ? 1 : 0 }}>Después</span>
          <input type="range" min={0} max={100} step={0.5} value={value} onChange={(e) => setValue(Number(e.target.value))}
            aria-label={title ? `Comparar: ${title}` : 'Comparar antes y después'} aria-valuetext={`${Math.round(value)} % del antes`}
            className="slider-input absolute inset-y-0 -left-[22px] m-0 h-full w-[calc(100%+44px)]" />
          <span aria-hidden="true" className="slider-line pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-surface" style={{ left: `${value}%` }}>
            <span className="slider-knob absolute top-1/2 left-1/2 grid size-11 -translate-1/2 place-items-center rounded-full bg-surface shadow-md">
              <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-ink stroke-2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6-6 6 6 6M15 6l6 6-6 6" /></svg>
            </span>
          </span>
        </div>
      )}
      <figcaption className="mt-3">
        {title && <h2 className="text-lg break-words">{title}</h2>}
        <p className="tabular text-sm text-muted">
          Antes: {formatDateTime(before.takenAt)}<br />{after.type === 'PROGRESS' ? TYPE_LABEL.PROGRESS : 'Después'}: {formatDateTime(after.takenAt)}
        </p>
        {differs && <button type="button" className="btn-text -ml-2" onClick={() => setWhole(!whole)}>{whole ? 'Ver con deslizador' : 'Ver completas'}</button>}
      </figcaption>
    </figure>
  );
}

const Layer = ({ photo: p }: { photo: SliderPhoto }) => (
  <>
    <img src={p.thumbUrl} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
    <img src={p.viewUrl} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
  </>
);
