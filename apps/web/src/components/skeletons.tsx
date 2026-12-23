import type { ReactNode } from 'react';
import { order } from './ui.tsx';

const Bone = ({ className }: { className: string }) => <div className={`skeleton rounded-lg ${className}`} />;
const Loading = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="status" className="skeleton-in"><span className="sr-only">{label}</span><div aria-hidden="true">{children}</div></div>
);

// Cada esqueleto mide lo mismo que su contenido, para que nada salte al cargar.
export const ProjectsSkeleton = () => (
  <Loading label="Cargando tus proyectos">
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} style={order(i)} className="overflow-hidden rounded-2xl border border-subtle bg-surface">
          <div className="skeleton aspect-[4/3]" />
          <div className="p-4"><Bone className="h-7 w-2/3" /><Bone className="mt-2 h-5 w-1/2" /><Bone className="mt-2 h-1.5" /></div>
        </div>
      ))}
    </div>
  </Loading>
);

export const StagesSkeleton = ({ count = 4 }: { count?: number }) => (
  <Loading label="Cargando etapas">
    <div className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
      {Array.from({ length: Math.min(count, 8) }, (_, i) => (
        <div key={i} className="flex items-center gap-4 p-3">
          <Bone className="size-16 shrink-0 rounded-xl" />
          <div className="flex-1"><Bone className="h-6 w-2/5" /><Bone className="mt-2 h-4 w-3/5" /></div>
        </div>
      ))}
    </div>
  </Loading>
);

export const PhotosSkeleton = ({ count = 9 }: { count?: number }) => (
  <Loading label="Cargando fotos">
    <div className="photo-grid">
      {Array.from({ length: Math.min(Math.max(count, 1), 18) }, (_, i) => <Bone key={i} className="aspect-square" />)}
    </div>
  </Loading>
);

export const RowsSkeleton = ({ label }: { label: string }) => (
  <Loading label={label}>
    <div className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 p-3">
          <Bone className="size-14 shrink-0 rounded-xl" />
          <div className="flex-1"><Bone className="h-5 w-1/2" /><Bone className="mt-2 h-4 w-2/3" /></div>
          <Bone className="h-5 w-16" />
        </div>
      ))}
    </div>
  </Loading>
);

export const CompareSkeleton = () => (
  <Loading label="Cargando comparaciones"><Bone className="aspect-[4/3] w-full rounded-2xl" /><Bone className="mt-3 h-5 w-2/3" /></Loading>
);
