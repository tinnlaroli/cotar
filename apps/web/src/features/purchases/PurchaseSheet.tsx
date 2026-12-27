import { createUploadsResponse, purchase as purchaseSchema, type Purchase, type PurchaseInput } from '@cotar/shared';
import { Receipt, Trash2 } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BottomSheet, FormError } from '../../components/ui.tsx';
import { api, ApiError } from '../../lib/api.ts';
import { parseMoney, parseQuantity, toInputValue } from '../../lib/format.ts';
import { meQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { refresh, sendToTrash } from '../../lib/trash.ts';
import { preparePhoto, type PreparedPhoto } from '../upload/prepare.ts';
import { sendFile } from '../upload/uploads.ts';

const UNITS = ['piezas', 'bultos', 'cubetas', 'litros', 'kg', 'm', 'm²', 'm³', 'cajas', 'rollos'];

async function attachImage(target: Purchase, image: PreparedPhoto) {
  const { uploads } = await api(createUploadsResponse, 'POST', `/stages/${target.stageId}/uploads`, {
    // El mismo recibo puede amparar varias compras: repetirlo aquí es normal.
    files: [{ clientId: 'recibo', mime: image.mime, bytes: image.file.size, sha256: image.sha256, allowDuplicate: true }],
  });
  const ticket = uploads[0]!;
  await sendFile(ticket, image.file, () => {});
  for (let n = 1; ; n++) {
    try {
      return await api(purchaseSchema, 'POST', `/purchases/${target.id}/image`, { uploadId: ticket.uploadId });
    } catch (err) {
      if (!(err instanceof ApiError && (err.transient || err.code === 'NOT_UPLOADED')) || n === 3) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1000 * n));
    }
  }
}

export function PurchaseSheet({ purchase, stages, defaultStageId, onClosed }: {
  purchase: Purchase | null; stages: { id: string; name: string }[]; defaultStageId?: string; onClosed: () => void;
}) {
  const [open, setOpen] = useState(true);
  const maxBytes = useQuery(meQuery).data?.maxUploadBytes;
  const [form, setForm] = useState({
    name: purchase?.name ?? '', details: purchase?.details ?? '',
    quantity: purchase?.quantity?.toString() ?? '', unit: purchase?.unit ?? '',
    total: purchase?.totalCents != null ? (purchase.totalCents / 100).toFixed(2) : '',
    store: purchase?.store ?? '', purchasedOn: purchase?.purchasedOn ?? toInputValue(new Date()).slice(0, 10),
    stageId: purchase?.stageId ?? defaultStageId ?? stages[0]!.id,
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const [image, setImage] = useState<PreparedPhoto | null>(null);
  const [imageError, setImageError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // Si la compra se guardó y la foto no, reintentar edita esa compra en vez de crear otra.
  const saved = useRef(purchase);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.previewUrl); }, [image]);

  const total = parseMoney(form.total);
  const quantity = parseQuantity(form.quantity);
  const pick = async (file?: File) => {
    if (!file || !maxBytes) return;
    setImageError('');
    try { setImage(await preparePhoto(file, maxBytes)); } catch (err) { setImageError(err instanceof Error ? err.message : 'No pudimos leerla.'); }
  };
  const save = useMutation({
    mutationFn: async () => {
      const { stageId, name, details, unit, store, purchasedOn } = form;
      const body: PurchaseInput = { name, details, unit, store, purchasedOn, quantity: quantity ?? null, totalCents: total ?? null };
      saved.current = saved.current
        ? await api(purchaseSchema, 'PATCH', `/purchases/${saved.current.id}`, { ...body, stageId })
        : await api(purchaseSchema, 'POST', `/stages/${stageId}/purchases`, body);
      if (image) {
        try { await attachImage(saved.current, image); } catch {
          throw new ApiError(0, 'IMAGE', 'La compra se guardó, pero la foto no se subió. Toca Guardar para intentarlo otra vez.');
        }
      }
    },
    onSuccess: () => { setOpen(false); showToast(purchase ? 'Compra actualizada.' : 'Compra guardada.'); },
    onSettled: () => refresh(),
  });
  const preview = image?.previewUrl ?? purchase?.viewUrl;
  const label = 'grid min-w-0 grid-cols-1 gap-1.5 font-medium';
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onClosed={onClosed} title={purchase ? 'Compra' : 'Agregar compra'}>
      <form className="grid grid-cols-1 gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); if (total !== undefined && quantity !== undefined) save.mutate(); }}>
        <label className={label}>Material
          <input className="field" required maxLength={120} data-autofocus={purchase ? undefined : true} placeholder="Impermeabilizante" value={form.name} onChange={set('name')} />
        </label>
        <label className={label}>Marca, color o modelo (opcional)
          <input className="field" maxLength={500} placeholder="Rojo, 5 años" value={form.details} onChange={set('details')} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Cantidad
            <input className="field tabular" inputMode="decimal" placeholder="2" value={form.quantity} aria-invalid={quantity === undefined} onChange={set('quantity')} />
          </label>
          <label className={label}>Unidad
            <input className="field" maxLength={20} list="units" placeholder="cubetas" value={form.unit} onChange={set('unit')} />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
        </div>
        {quantity === undefined && <p role="alert" className="-mt-2 text-sm font-medium">Escribe la cantidad con números, por ejemplo 2.5.</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Total pagado
            <input className="field tabular" inputMode="decimal" placeholder="$1,250.00" value={form.total} aria-invalid={total === undefined} onChange={set('total')} />
          </label>
          <label className={label}>Fecha
            <input type="date" className="field tabular" required min="1990-01-01" value={form.purchasedOn} onChange={set('purchasedOn')} />
          </label>
        </div>
        {total === undefined && <p role="alert" className="-mt-2 text-sm font-medium">Escribe el total en pesos, por ejemplo 1,250.50.</p>}
        <label className={label}>Tienda (opcional)
          <input className="field" maxLength={120} value={form.store} onChange={set('store')} />
        </label>
        {stages.length > 1 && (
          <label className={label}>Etapa
            <select className="field" value={form.stageId} onChange={set('stageId')}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
        )}
        <div>
          {preview && <img key={preview} src={preview} alt="Foto de la compra" className="rise mb-3 max-h-72 w-full rounded-xl bg-canvas object-contain" />}
          <button type="button" className="btn btn-quiet w-full" onClick={() => input.current?.click()}><Receipt />{preview ? 'Cambiar foto' : 'Agregar foto del material o recibo'}</button>
          <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" aria-label="Foto de la compra"
            onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          {imageError && <p role="alert" className="mt-2 text-sm font-medium">{imageError}</p>}
        </div>
        <FormError error={save.error} />
        <button className="btn btn-primary sticky bottom-0" disabled={save.isPending || !form.name.trim() || total === undefined || quantity === undefined}>
          {save.isPending ? (image ? 'Guardando y subiendo foto…' : 'Guardando…') : 'Guardar'}
        </button>
        {purchase && <button type="button" className="btn btn-quiet" disabled={save.isPending}
          onClick={() => void sendToTrash(`/purchases/${purchase.id}`, 'Compra en la papelera.', () => setOpen(false))}><Trash2 />Enviar a la papelera</button>}
      </form>
    </BottomSheet>
  );
}
