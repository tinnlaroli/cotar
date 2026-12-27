import { Download } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { queryClient } from '../../app/query.ts';
import { ErrorState } from '../../components/ui.tsx';
import { formatBytes, plural } from '../../lib/format.ts';
import { exportQuery } from '../../lib/queries.ts';

export function DownloadSheet({ projectId }: { projectId: string }) {
  const query = exportQuery(projectId);
  const { data, error, refetch } = useQuery({ ...query, staleTime: 0 });
  const [stageId, setStageId] = useState('');
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => { setStarted(false); void queryClient.invalidateQueries({ queryKey: query.queryKey }); }, 5000);
    return () => clearTimeout(timer);
  }, [started]);
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <div role="status"><span className="sr-only">Cargando</span><div className="skeleton h-40 rounded-xl" /></div>;
  const chosen = data.stages.find((s) => s.id === stageId) ?? data;
  const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const href = `/api/${stageId ? `stages/${stageId}` : `projects/${projectId}`}/export?tz=${tz}`;
  const size = (s: { photos: number; bytes: number }) => `${plural(s.photos, 'foto', 'fotos')} · ${formatBytes(s.bytes)}`;
  return (
    <div className="grid grid-cols-1 gap-4">
      <label className="grid gap-1.5 font-medium">Qué descargar
        <select className="field" value={stageId} onChange={(e) => setStageId(e.target.value)}>
          <option value="">Toda la obra ({size(data)})</option>
          {data.stages.filter((s) => s.photos).map((s) => <option key={s.id} value={s.id}>{s.name} ({size(s)})</option>)}
        </select>
      </label>
      <p className="text-muted">Un ZIP con tus fotos originales en carpetas por etapa, los recibos y listas para Excel.</p>
      <p className="rounded-xl bg-selected p-3 font-medium">Incluye tus fotos privadas y puede contener la ubicación donde se tomaron. Piénsalo antes de reenviarlo.</p>
      {data.exportsLeft === 0
        ? <p role="alert" className="font-medium">Llegaste al máximo de descargas por hoy. Intenta mañana.</p>
        : chosen.bytes > 200e6 && <p className="text-sm text-muted">Pesa bastante: usa Wi-Fi, o descarga una etapa a la vez.</p>}
      {started
        ? <p role="status" className="rise min-h-12 content-center text-center font-semibold">La descarga empezó. No cierres Cotar hasta que termine.</p>
        : data.exportsLeft > 0 && chosen.photos > 0 && <a className="btn btn-primary" href={href} download onClick={() => setStarted(true)}><Download />Descargar {size(chosen)}</a>}
      {!chosen.photos && <p className="font-medium">Todavía no hay fotos que descargar.</p>}
    </div>
  );
}
