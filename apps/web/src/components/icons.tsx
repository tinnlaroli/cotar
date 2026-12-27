import {
  Bath, BedDouble, BrickWall, BrushCleaning, Building2, CircleCheck, CircleDashed, CookingPot, DoorOpen, Droplets, Grid2x2,
  Hammer, History, House, PaintRoller, Sparkles, Store, Trees, Umbrella, Warehouse, Zap, type LucideIcon,
} from 'lucide-react';
import type { PhotoType, StageStatus } from '@cotar/shared';
import { kindOf, type Kind } from '../lib/kind.ts';

// Lucide es el único paquete de iconos de Cotar. El tamaño base está en index.css (.lucide).
// Regla: icono solo para lo que se reconoce sin leer; lo principal conserva su palabra.
export type { LucideIcon };

export const TYPE_ICON: Record<PhotoType, LucideIcon> = { BEFORE: History, PROGRESS: Hammer, AFTER: Sparkles };
export const STATUS_ICON: Record<StageStatus, LucideIcon> = { TODO: CircleDashed, IN_PROGRESS: Hammer, DONE: CircleCheck };

const KIND_ICON: Record<Kind, LucideIcon> = {
  roof: Warehouse, proof: Umbrella, door: DoorOpen, paint: PaintRoller, clean: BrushCleaning, water: Droplets, power: Zap,
  kitchen: CookingPot, bath: Bath, bed: BedDouble, floor: Grid2x2, wall: BrickWall, garden: Trees,
  shop: Store, building: Building2, house: House,
};
/** El icono de una obra o etapa, por su nombre. */
export function KindIcon({ name, fallback: Fallback = Hammer, className }: { name: string; fallback?: LucideIcon; className?: string }) {
  const kind = kindOf(name);
  const Icon = kind ? KIND_ICON[kind] : Fallback;
  return <Icon className={className} />;
}

/** Icono y número; la palabra queda para el lector de pantalla y al pasar el ratón. */
export const Stat = ({ icon: Icon, value, label }: { icon: LucideIcon; value: string | number; label: string }) => (
  <span className="tabular inline-flex items-center gap-1" title={label}>
    <Icon className="size-4" /><span aria-hidden="true">{value}</span><span className="sr-only">{label}</span>
  </span>
);

export const StatusTag = ({ status, label }: { status: StageStatus; label: string }) => {
  const Icon = STATUS_ICON[status];
  return <span className={`inline-flex items-center gap-1 ${status === 'DONE' ? 'font-semibold text-brand' : ''}`}><Icon className="size-4" />{label}</span>;
};

/** Botón redondo sin texto visible: siempre lleva nombre para lector de pantalla y ratón. */
export const IconButton = ({ icon: Icon, label, onClick, className = 'border border-subtle bg-surface' }: {
  icon: LucideIcon; label: string; onClick: () => void; className?: string;
}) => (
  <button type="button" aria-label={label} title={label} onClick={onClick}
    className={`press grid size-11 shrink-0 place-items-center rounded-full ${className}`}><Icon /></button>
);
