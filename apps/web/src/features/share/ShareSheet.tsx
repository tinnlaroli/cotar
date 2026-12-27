import { shareResponse } from '@cotar/shared';
import { Copy, Eye, Link, Power, RefreshCw, Send } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { z } from 'zod';
import { queryClient } from '../../app/query.ts';
import { Check, ErrorState, FormError } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatDateTime, plural } from '../../lib/format.ts';
import { shareQuery } from '../../lib/queries.ts';

const DAYS = [['', 'Nunca'], ['7', 'En 7 días'], ['30', 'En 30 días'], ['90', 'En 90 días']] as const;

export function ShareSheet({ projectId }: { projectId: string }) {
  const query = shareQuery(projectId);
  const { data: share, error, refetch } = useQuery(query);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const save = (data: z.infer<typeof shareResponse>) => { queryClient.setQueryData(query.queryKey, data); setCopied(false); };
  const update = useMutation({
    mutationFn: (body: { enabled: boolean; expiresAt?: string | null }) => api(shareResponse, 'PUT', `/projects/${projectId}/share`, body),
    onSuccess: (data) => save(data),
  });
  const rotate = useMutation({
    mutationFn: () => api(shareResponse, 'POST', `/projects/${projectId}/share/rotate`),
    onSuccess: (data) => { save(data); setConfirming(false); },
  });
  if (error && !share) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!share) return <div role="status"><span className="sr-only">Cargando</span><div className="skeleton h-40 rounded-xl" /></div>;
  const busy = update.isPending || rotate.isPending;
  const failure = <FormError error={update.error ?? rotate.error} />;
  const what = (
    <div className="rounded-xl bg-canvas p-3">
      <p className="font-medium">
        {share.publicPhotos === 1 ? 'Se verá 1 foto' : `Se verán ${share.publicPhotos} fotos`}
        {share.privatePhotos > 0 && `. ${plural(share.privatePhotos, 'privada queda oculta', 'privadas quedan ocultas')}`}.
      </p>
      <p className="mt-1 text-sm text-muted">También la descripción de la obra, y los textos y fechas de las fotos. No se comparten tus notas, compras ni la ubicación.</p>
    </div>
  );
  if (!share.enabled) {
    return (
      <div className="grid gap-4">
        <p>Crea un enlace de solo lectura. Quien lo tenga podrá ver la obra sin cuenta, y puedes apagarlo cuando quieras.</p>
        {what}{failure}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => update.mutate({ enabled: true })}><Link />Activar enlace</button>
      </div>
    );
  }
  const copy = async () => {
    await navigator.clipboard.writeText(share.url);
    setCopied(true);
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      {what}
      <label className="grid gap-1.5 font-medium">Enlace activo
        <input className="field" readOnly value={share.url} onFocus={(e) => e.target.select()} />
      </label>
      <div className="flex gap-3">
        <button type="button" className="btn btn-primary flex-1 px-3" onClick={() => void copy()}>{copied ? <Check onBrand /> : <Copy />}<span role="status">{copied ? 'Copiado' : 'Copiar'}</span></button>
        {'share' in navigator && (
          // Cancelar el panel del sistema rechaza la promesa: no es un error.
          <button type="button" className="btn btn-quiet flex-1" onClick={() => void navigator.share({ url: share.url }).catch(() => {})}><Send />Enviar</button>
        )}
      </div>
      <label className="grid gap-1.5 font-medium">Caduca
        <select className="field" disabled={busy} value={share.expiresAt ? 'set' : ''}
          onChange={(e) => update.mutate({ enabled: true, expiresAt: e.target.value ? new Date(Date.now() + Number(e.target.value) * 86_400_000).toISOString() : null })}>
          {share.expiresAt && <option value="set">El {formatDateTime(share.expiresAt)}</option>}
          {DAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {failure}
      <a className="btn btn-quiet" href={share.url} target="_blank" rel="noreferrer"><Eye />Ver como invitado</a>
      {confirming ? (
        <div className="rise grid gap-3 rounded-xl border border-subtle p-3">
          <p className="font-medium">El enlace anterior dejará de funcionar para quienes ya lo tienen.</p>
          <div className="flex gap-3">
            <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirming(false)}>Cancelar</button>
            <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={() => rotate.mutate()}>Cambiar</button>
          </div>
        </div>
      ) : <button type="button" className="btn btn-quiet" onClick={() => setConfirming(true)}><RefreshCw />Cambiar por uno nuevo</button>}
      <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => update.mutate({ enabled: false })}><Power />Apagar enlace</button>
    </div>
  );
}
