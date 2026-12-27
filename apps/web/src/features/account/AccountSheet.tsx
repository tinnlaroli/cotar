import { CloudAlert, CloudCheck, LogOut, MonitorSmartphone, ShieldCheck, Smartphone, UserX } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { queryClient } from '../../app/query.ts';
import { FormError, Progress } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatBytes, plural } from '../../lib/format.ts';
import { useInstall } from '../../lib/pwa.ts';
import { meQuery } from '../../lib/queries.ts';
import { isActive } from '../upload/queue.ts';
import { uploads, useUploads } from '../upload/uploads.ts';

const leave = () => { uploads.reset(); queryClient.clear(); window.location.assign('/'); };

export function AccountSheet({ email }: { email: string }) {
  const pending = useUploads().some(isActive);
  const install = useInstall();
  const { data } = useQuery({ ...meQuery, staleTime: 0 });
  const logout = useMutation({ mutationFn: (path: string) => api(null, 'POST', path), onSuccess: leave });
  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="-mt-2 break-all text-muted">{email}</p>
      {data && <Backup copies={data.copies} />}
      {data && (
        <div>
          <p className="tabular mb-2 text-sm text-muted">Espacio usado: {formatBytes(data.usage.bytes)} de {formatBytes(data.usage.limitBytes)}</p>
          <Progress className="h-1.5 rounded-full" value={Math.min(1, data.usage.bytes / data.usage.limitBytes)} />
        </div>
      )}
      {install.prompt && <button type="button" className="btn btn-primary" onClick={() => void install.prompt!()}><Smartphone />Instalar Cotar en este dispositivo</button>}
      {install.ios && <p className="rounded-xl bg-canvas p-3">Para instalarla en tu iPhone, abre Cotar en Safari, toca <strong>Compartir</strong> y luego <strong>Agregar a inicio</strong>.</p>}
      {pending && <p className="rounded-xl bg-selected p-3 font-medium">Hay fotos subiendo. Si sales ahora, se cancelan.</p>}
      <FormError error={logout.error} />
      <div className="grid gap-3">
        <button type="button" className="btn btn-quiet" disabled={logout.isPending} onClick={() => logout.mutate('/auth/logout')}><LogOut />Salir</button>
        <button type="button" className="btn btn-quiet" disabled={logout.isPending} onClick={() => logout.mutate('/auth/logout-all')}><MonitorSmartphone />Salir en todos los dispositivos</button>
      </div>
      <div className="border-t border-subtle pt-2">
        <a href="/privacidad" className="btn-text -ml-2"><ShieldCheck />Aviso de privacidad</a>
        <DeleteAccount />
      </div>
    </div>
  );
}

/** Único lugar que dice si ya se pueden borrar las fotos del teléfono. */
function Backup({ copies }: { copies: { photos: number; pending: number; reduced: number } }) {
  if (!copies.photos) return null;
  return (
    <div className="rounded-xl bg-canvas p-3">
      <p className="flex gap-2 font-medium">{copies.pending ? <CloudAlert /> : <CloudCheck className="text-brand" />}<span>{copies.pending
        ? `${plural(copies.pending, 'foto aún no tiene', 'fotos aún no tienen')} segunda copia`
        : `${copies.photos === 1 ? 'Tu foto tiene' : `Tus ${copies.photos} fotos tienen`} segunda copia`}</span></p>
      <p className="mt-1 text-sm text-muted">{copies.pending
        ? 'Consérvalas también en tu teléfono. Cada foto dice si ya la tiene.'
        : 'Ya puedes borrarlas de tu teléfono.'}
      {copies.reduced > 0 && ` ${plural(copies.reduced, 'se guardó', 'se guardaron')} en tamaño reducido: si quieres el original, consérvalo.`}</p>
    </div>
  );
}

function DeleteAccount() {
  const [value, setValue] = useState('');
  const remove = useMutation({ mutationFn: () => api(null, 'DELETE', '/me', { email: value }), onSuccess: leave });
  return (
    <details>
      <summary className="btn-text -ml-2 list-none"><UserX />Eliminar cuenta</summary>
      <form className="rise mt-2 grid gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); remove.mutate(); }}>
        <p>Se cierran tus sesiones, se apagan tus enlaces y todo se borra en 30 días. Si entras antes, la eliminación se cancela y tus obras te esperan en la papelera.</p>
        <p className="font-medium">Si quieres conservar tus fotos, descarga primero tus obras.</p>
        <label className="grid gap-1.5 font-medium">Escribe tu correo para confirmar
          <input className="field" type="email" required autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <FormError error={remove.error} />
        <button className="btn border border-ink bg-before text-ink" disabled={remove.isPending || !value}>Eliminar mi cuenta</button>
      </form>
    </details>
  );
}
