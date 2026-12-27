import { Camera, Images } from 'lucide-react';
import { useRef } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
export interface Picked { files: File[]; fromCamera: boolean }

/** Las dos formas de agregar fotos, iguales en toda la app. */
export function PickButtons({ onPick, disabled = false, single = false }: {
  onPick: (picked: Picked) => void; disabled?: boolean; single?: boolean;
}) {
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pick = (input: HTMLInputElement, fromCamera: boolean) => {
    if (input.files?.length) onPick({ files: [...input.files], fromCamera });
    input.value = ''; // Permite elegir otra vez el mismo archivo.
  };
  return (
    <div className="flex gap-3">
      <button type="button" className="btn btn-quiet flex-1 px-2" disabled={disabled} onClick={() => camera.current?.click()}>
        <Camera />
        Tomar foto
      </button>
      <button type="button" className="btn btn-primary flex-1 px-2" disabled={disabled} onClick={() => gallery.current?.click()}><Images />{single ? 'Elegir foto' : 'Elegir fotos'}</button>
      <input ref={gallery} type="file" hidden multiple={!single} accept={ACCEPT} aria-label={single ? 'Elegir foto' : 'Elegir fotos'} onChange={(e) => pick(e.target, false)} />
      <input ref={camera} type="file" hidden accept="image/*" capture="environment" aria-label="Tomar foto" onChange={(e) => pick(e.target, true)} />
    </div>
  );
}
