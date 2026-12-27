import { PHOTO_TYPES, photo as photoSchema, type Photo } from '@cotar/shared';
import { LockKeyhole } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { TYPE_ICON } from '../../components/icons.tsx';
import { BottomSheet, FormError } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { SOURCE_LABEL, toInputValue, TYPE_LABEL } from '../../lib/format.ts';
import { projectQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { refresh } from '../../lib/trash.ts';
import { isPlausible } from '../upload/taken-at.ts';

export function EditPhotoSheet({ photo, projectId, onClosed }: { photo: Photo; projectId?: string; onClosed: () => void }) {
  const [open, setOpen] = useState(true);
  const original = toInputValue(new Date(photo.takenAt));
  const [caption, setCaption] = useState(photo.caption ?? '');
  const [date, setDate] = useState(original);
  const [type, setType] = useState(photo.type);
  const [stageId, setStageId] = useState(photo.stageId);
  const [isPrivate, setPrivate] = useState(photo.isPrivate);
  const stages = useQuery({ ...projectQuery(projectId ?? ''), enabled: !!projectId }).data?.stages ?? [];
  const valid = isPlausible(new Date(date));

  // Solo viaja lo que cambió: reenviar la fecha la marcaría como editada a mano.
  const changes = {
    ...(caption.trim() !== (photo.caption ?? '') && { caption }), ...(date !== original && valid && { takenAt: new Date(date).toISOString() }),
    ...(type !== photo.type && { type }), ...(stageId !== photo.stageId && { stageId }), ...(isPrivate !== photo.isPrivate && { isPrivate }),
  };
  const save = useMutation({
    mutationFn: () => api(photoSchema, 'PATCH', `/photos/${photo.id}`, changes),
    onSuccess: async () => {
      if (stageId !== photo.stageId) showToast(`Foto movida a ${stages.find((s) => s.id === stageId)?.name}.`);
      else if (type !== photo.type) showToast(`Foto movida a ${TYPE_LABEL[type]}.`);
      setOpen(false);
      await refresh();
    },
  });
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onClosed={onClosed} title="Editar foto">
      <form className="grid grid-cols-1 gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <label className="grid gap-1.5 font-medium">Descripción
          <textarea className="field field-sizing-content max-h-48 min-h-12 resize-none py-3" rows={1} maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>
        <label className="grid min-w-0 grid-cols-1 gap-1.5 font-medium">Fecha en que se tomó
          <input type="datetime-local" className="field tabular" required min="1990-01-01T00:00" value={date} aria-invalid={!valid} onChange={(e) => setDate(e.target.value)} />
          <span className="text-sm font-normal text-muted">{date === original ? SOURCE_LABEL[photo.takenAtSource] : SOURCE_LABEL.MANUAL}</span>
        </label>
        {!valid && <p role="alert" className="text-sm font-medium">La fecha debe estar entre 1990 y hoy.</p>}
        <fieldset className="grid grid-cols-3 gap-2">
          <legend className="mb-2 font-medium">¿De cuándo es la foto?</legend>
          {PHOTO_TYPES.map((t) => {
            const TypeIcon = TYPE_ICON[t];
            return <label key={t} className="press grid min-h-16 cursor-pointer place-content-center place-items-center gap-0.5 rounded-xl border border-subtle font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
              <input type="radio" name="photo-type" className="sr-only" checked={t === type} onChange={() => setType(t)} /><TypeIcon />{TYPE_LABEL[t]}
            </label>;
          })}
        </fieldset>
        {stages.length > 1 && (
          <label className="grid gap-1.5 font-medium">Etapa
            <select className="field" value={stageId} onChange={(e) => setStageId(e.target.value)}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
        )}
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
          <span><span className="flex items-center gap-1.5 font-medium"><LockKeyhole className="size-4" />Privada</span><span className="block text-sm text-muted">No aparecerá cuando compartas la obra.</span></span>
        </label>
        <FormError error={save.error} />
        <button className="btn btn-primary" disabled={save.isPending || !valid || !Object.keys(changes).length}>Guardar</button>
      </form>
    </BottomSheet>
  );
}
