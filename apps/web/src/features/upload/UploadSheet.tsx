import { PHOTO_TYPES, type PhotoType, type TakenAtSource } from '@cotar/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader } from '../../components/Loader.tsx';
import { BottomSheet, order, Progress } from '../../components/ui.tsx';
import { plural, SOURCE_LABEL, toInputValue, TYPE_LABEL } from '../../lib/format.ts';
import { preparePhoto, type PreparedPhoto } from './prepare.ts';
import { isPlausible } from './taken-at.ts';
import { uploads } from './uploads.ts';

interface Draft extends PreparedPhoto { id: number; date: string; source: TakenAtSource; caption: string }
const doubtful = (d: Draft) => d.source === 'FILE' || d.source === 'UPLOAD';

export function UploadSheet({ files, stageId, stageName, defaultType, maxBytes, onClosed }: {
  files: File[]; stageId: string; stageName: string; defaultType: PhotoType; maxBytes: number; onClosed: () => void;
}) {
  const [type, setType] = useState(defaultType);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [rejected, setRejected] = useState<{ name: string; reason: string }[]>([]);
  const [repeated, setRepeated] = useState(0);
  const [progress, setProgress] = useState(0);
  const [allDate, setAllDate] = useState('');
  const [open, setOpen] = useState(true);
  const handedOff = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const ready: Draft[] = [];
    const bad: { name: string; reason: string }[] = [];
    const seen = new Set<string>();
    let twins = 0;
    void (async () => {
      // De una en una: varias fotos de 10 MB a la vez agotan la memoria de un teléfono.
      for (const [id, file] of files.entries()) {
        if (cancelled) break;
        try {
          const p = await preparePhoto(file, maxBytes);
          if (seen.has(p.sha256)) { twins++; URL.revokeObjectURL(p.previewUrl); }
          else {
            seen.add(p.sha256);
            ready.push({ ...p, id, date: toInputValue(p.takenAt), source: p.takenAtSource, caption: '' });
          }
        } catch (err) {
          bad.push({ name: file.name, reason: err instanceof Error ? err.message : 'No pudimos leerla.' });
        }
        if (!cancelled) setProgress(id + 1);
      }
      if (cancelled) { for (const d of ready) URL.revokeObjectURL(d.previewUrl); return; }
      ready.sort((a, b) => Number(doubtful(b)) - Number(doubtful(a)) || a.id - b.id);
      setDrafts(ready); setRejected(bad); setRepeated(twins);
    })();
    return () => {
      cancelled = true;
      if (!handedOff.current) for (const d of ready) URL.revokeObjectURL(d.previewUrl);
    };
  }, [files, maxBytes]);

  const update = (id: number, change: Partial<Draft>) =>
    setDrafts((all) => all.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const setDate = (d: Draft, date: string): Draft => ({ ...d, date, source: 'MANUAL' });
  const valid = (d: Draft) => isPlausible(new Date(d.date));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!drafts.every(valid)) return;
    handedOff.current = true;
    uploads.add(drafts.map((d) => ({
      stageId, stageName, type, file: d.file, mime: d.mime, sha256: d.sha256, isOriginal: d.isOriginal,
      caption: d.caption.trim(), previewUrl: d.previewUrl, takenAtSource: d.source,
      // Sin edición se conserva la hora exacta, con segundos.
      takenAt: (d.source === 'MANUAL' ? new Date(d.date) : d.takenAt).toISOString(),
    })));
    setOpen(false);
  };

  const reading = progress < files.length;
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onClosed={onClosed} title={reading ? `Agregar a ${stageName}` : `Agregar ${plural(drafts.length, 'foto', 'fotos')} a ${stageName}`}>
      {reading ? (
        <>
          <Loader local label={`Leyendo foto ${progress + 1} de ${files.length}`} />
          <Progress className="h-1.5 rounded-full" value={progress / files.length} />
        </>
      ) : (
        <form onSubmit={submit} className="rise grid grid-cols-1 gap-5">
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-2 font-medium">Momento de la obra</legend>
            {PHOTO_TYPES.map((t) => (
              <label key={t} className="press grid min-h-11 cursor-pointer place-items-center rounded-xl border border-subtle font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
                <input type="radio" name="type" className="sr-only" checked={t === type} onChange={() => setType(t)} />{TYPE_LABEL[t]}
              </label>
            ))}
          </fieldset>
          {repeated > 0 && <p className="text-muted">Quitamos {plural(repeated, 'foto repetida', 'fotos repetidas')} de tu selección.</p>}
          {rejected.length > 0 && (
            <ul role="alert" className="rounded-xl bg-before p-3 text-sm font-medium">
              {rejected.map((r, i) => <li key={i} className="break-words">{r.name}: {r.reason}</li>)}
            </ul>
          )}
          {drafts.length > 1 && (
            <div className="flex items-end gap-2">
              <label className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 text-sm font-medium">Una fecha para todas
                <input type="datetime-local" className="field" min="1990-01-01T00:00" value={allDate} onChange={(e) => setAllDate(e.target.value)} />
              </label>
              <button type="button" className="btn btn-quiet" disabled={!isPlausible(new Date(allDate))}
                onClick={() => setDrafts((all) => all.map((d) => setDate(d, allDate)))}>Aplicar</button>
            </div>
          )}
          <ul className="grid grid-cols-1 gap-4">
            {drafts.map((d, i) => (
              <li key={d.id} className="rise flex gap-3" style={order(i)}>
                <img src={d.previewUrl} alt={d.name} className="size-20 shrink-0 rounded-xl bg-subtle object-cover text-[0.625rem]" />
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2">
                  <label className="grid grid-cols-1 gap-1 text-sm">
                    <span className={doubtful(d) ? 'w-fit rounded-md bg-selected px-1.5 font-semibold' : 'text-muted'}>{SOURCE_LABEL[d.source]}</span>
                    <input type="datetime-local" className="field tabular" required min="1990-01-01T00:00" value={d.date}
                      aria-invalid={!valid(d)} onChange={(e) => update(d.id, setDate(d, e.target.value))} />
                  </label>
                  {!valid(d) && <p role="alert" className="text-sm font-medium">La fecha debe estar entre 1990 y hoy.</p>}
                  <input className="field" maxLength={500} placeholder="Descripción (opcional)" aria-label={`Descripción de ${d.name}`}
                    value={d.caption} onChange={(e) => update(d.id, { caption: e.target.value })} />
                  {!d.isOriginal && <p className="text-sm text-muted">Pesa demasiado: se guardará en tamaño reducido.</p>}
                </div>
              </li>
            ))}
          </ul>
          {drafts.length > 0 && (
            <button className="btn btn-primary sticky bottom-0" disabled={!drafts.every(valid)}>Subir {plural(drafts.length, 'foto', 'fotos')}</button>
          )}
        </form>
      )}
    </BottomSheet>
  );
}
