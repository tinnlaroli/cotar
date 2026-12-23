import type { Purchase } from '@cotar/shared';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Sin distinguir acentos ni mayúsculas; cada palabra puede estar en un campo distinto. */
export function matches(p: Purchase, search: string): boolean {
  const text = plain([p.name, p.details, p.store].filter(Boolean).join(' '));
  return plain(search).split(/\s+/).every((word) => text.includes(word));
}

export function groupByStage<S extends { id: string }>(items: Purchase[], stages: S[]) {
  return stages.flatMap((stage) => {
    const own = items.filter((p) => p.stageId === stage.id);
    return own.length ? [{ stage, items: own, totalCents: sumCents(own) }] : [];
  });
}
export const sumCents = (items: Purchase[]) => items.reduce((n, p) => n + (p.totalCents ?? 0), 0);
