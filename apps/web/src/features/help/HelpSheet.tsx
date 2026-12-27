import { ChevronRight, Footprints, Share2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Go } from '../../components/Go.tsx';

interface Topic { id: string; title: string; art: ReactNode; steps: ReactNode[]; note?: string }

const Frame = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 160 72" className="h-20 w-auto rounded-xl bg-surface" aria-hidden="true">{children}</svg>
);
const House = ({ x, className }: { x: number; className: string }) => <path d={`M${x} 34l16-13 16 13v20H${x}z`} className={className} />;

const TOPICS: Topic[] = [
  {
    id: 'foto', title: 'Guardar una foto',
    art: <Frame><rect x="16" y="40" width="128" height="20" rx="7" className="fill-brand" /><path d="M80 45v10M75 50h10" className="stroke-white stroke-2" /><path d="M66 12h7l3-4h8l3 4h7v18H66z" className="fill-none stroke-ink stroke-2" /><circle cx="80" cy="20" r="5" className="fill-none stroke-ink stroke-2" /></Frame>,
    steps: ['En el inicio, toca “Agregar foto”.', 'Revisa en qué parte de la obra se guardará. Con “Cambiar” eliges otra.', 'Toma la foto o elígela de tu teléfono.', 'Marca si es de antes, durante o después, y toca “Guardar foto”.'],
    note: 'Espera a ver ✓ “Tu foto ya está guardada” antes de cerrar Cotar.',
  },
  {
    id: 'etapas', title: 'Separar la obra en partes',
    art: <Frame>{[8, 28, 48].map((y, i) => <g key={y}><rect x="24" y={y} width="112" height="16" rx="5" className="fill-canvas stroke-subtle" /><rect x="28" y={y + 3} width="10" height="10" rx="2" className={['fill-before', 'fill-selected', 'fill-brand'][i]} /><path d={`M46 ${y + 8}h${[34, 48, 26][i]}`} className="stroke-ink stroke-2" /></g>)}</Frame>,
    steps: ['Abre tu obra.', 'Toca “+ Etapa” y ponle nombre: Techo, Piso, Pintura…', 'Dentro de cada etapa puedes marcar si está en proceso o terminada.'],
  },
  {
    id: 'comparar', title: 'Comparar el antes y el después',
    art: <Frame><rect x="24" y="8" width="56" height="56" className="fill-before" /><rect x="80" y="8" width="56" height="56" className="fill-brand" /><House x={64} className="fill-white" /><path d="M80 8v56" className="stroke-ink stroke-2" /><circle cx="80" cy="36" r="7" className="fill-selected stroke-ink stroke-2" /></Frame>,
    steps: ['Entra a la etapa y toca “Comparar”.', 'Toca “Nueva comparación” y elige una foto de antes y otra de después.', 'Arrastra la línea con el dedo para ver el cambio.'],
    note: 'Queda mejor si las dos fotos se tomaron desde el mismo lugar.',
  },
  {
    id: 'compras', title: 'Anotar lo que compré',
    art: <Frame><path d="M56 8h48v54l-8-5-8 5-8-5-8 5-8-5-8 5z" className="fill-canvas stroke-ink stroke-2" /><path d="M65 20h30M65 30h20" className="stroke-muted stroke-2" /><path d="M65 42h30" className="stroke-brand stroke-3" /></Frame>,
    steps: ['Abre tu obra y toca “Compras de materiales”.', 'Agrega la compra: qué fue, cuánto costó y en qué tienda.', 'Si quieres, súmale una foto del recibo.'],
    note: 'Tus compras son privadas: no se ven al compartir la obra.',
  },
  {
    id: 'compartir', title: 'Enseñar la obra a mi familia',
    art: <Frame><House x={30} className="fill-brand" /><path d="M72 38h20m-6-6 6 6-6 6" className="fill-none stroke-ink stroke-2" /><circle cx="116" cy="26" r="8" className="fill-selected" /><path d="M102 54c0-18 28-18 28 0z" className="fill-selected" /></Frame>,
    steps: [<>Abre tu obra y toca <Share2 className="mx-0.5 inline size-5 align-[-0.25em]" role="img" aria-label="Compartir" />, arriba a la derecha.</>, 'Toca “Activar enlace”.', 'Toca “Copiar” o “Enviar” para mandarlo por mensaje. Lo pueden abrir sin cuenta.'],
    note: 'Solo pueden mirar. Lo apagas cuando quieras con “Apagar enlace”.',
  },
  {
    id: 'recuperar', title: 'Recuperar algo que borré',
    art: <Frame><path d="M64 24h32l-3 36H67zM60 24h40M74 18h12" className="fill-canvas stroke-ink stroke-2" /><path d="M80 52V34m-6 6 6-6 6 6" className="fill-none stroke-brand stroke-3" /></Frame>,
    steps: ['Si acabas de borrarlo, toca “Deshacer”.', 'Si ya pasó un rato, ve al inicio y toca “Papelera”, hasta abajo.', 'Toca “Restaurar” junto a lo que quieras recuperar.'],
    note: 'Tienes 30 días. Después se borra para siempre.',
  },
  {
    id: 'telefono', title: '¿Ya puedo borrar las fotos de mi teléfono?',
    art: <Frame><rect x="46" y="8" width="30" height="56" rx="5" className="fill-canvas stroke-ink stroke-2" /><rect x="52" y="16" width="18" height="18" rx="2" className="fill-before" /><path d="m92 38 8 8 16-20" className="fill-none stroke-brand stroke-3" /></Frame>,
    steps: ['Arriba a la derecha, toca el círculo con tu inicial.', 'Lee el recuadro de la segunda copia.', 'Bórralas solo si dice “Ya puedes borrarlas de tu teléfono”.'],
  },
];

/** Lo primero que se ofrece es lo que tiene que ver con la pantalla donde se pidió ayuda. */
const topicFor = (path: string) => (path.endsWith('/comparar') ? 'comparar' : path.endsWith('/compras') ? 'compras'
  : path === '/papelera' ? 'recuperar' : path.startsWith('/proyectos/') ? 'etapas' : 'foto');

export function HelpSheet({ onLeave }: { onLeave: () => void }) {
  const current = topicFor(useLocation().pathname);
  const topics = [...TOPICS].sort((a, b) => Number(b.id === current) - Number(a.id === current));
  return (
    <div className="grid grid-cols-1 gap-4">
      <ul className="divide-y divide-subtle border-y border-subtle">
        {topics.map((t) => (
          <li key={t.id}>
            {/* El mismo `name` deja abierta una sola respuesta a la vez. */}
            <details name="ayuda" open={t.id === current} className="group">
              <summary className="flex min-h-14 list-none items-center justify-between gap-3 py-2 font-semibold [&::-webkit-details-marker]:hidden">
                {t.title}<ChevronRight className="text-muted transition-transform group-open:rotate-90" />
              </summary>
              <div className="rise mb-4 rounded-2xl bg-canvas p-4">
                {t.art}
                <ol className="mt-3 grid gap-2">
                  {t.steps.map((s, i) => (
                    <li key={i} className="flex gap-3"><span aria-hidden="true" className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span><span>{s}</span></li>
                  ))}
                </ol>
                {t.note && <p className="mt-3 text-muted">{t.note}</p>}
              </div>
            </details>
          </li>
        ))}
      </ul>
      <div onClick={onLeave} className="grid"><Go to="/empezar" className="btn btn-quiet"><Footprints />Empezar otra obra paso a paso</Go></div>
    </div>
  );
}
