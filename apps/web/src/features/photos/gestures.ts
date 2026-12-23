/** A qué foto pasar al soltar: por distancia o por un gesto rápido. */
export function swipeStep(dx: number, ms: number, width: number, hasPrev: boolean, hasNext: boolean): -1 | 0 | 1 {
  const fast = Math.abs(dx) > 24 && Math.abs(dx) / Math.max(ms, 1) > 0.4;
  if (!fast && Math.abs(dx) < width * 0.3) return 0;
  if (dx < 0) return hasNext ? 1 : 0;
  return hasPrev ? -1 : 0;
}
/** En la primera y la última, la foto se resiste en vez de irse. */
export const resist = (dx: number, hasPrev: boolean, hasNext: boolean) =>
  (dx > 0 && !hasPrev) || (dx < 0 && !hasNext) ? dx / 3 : dx;

export interface View { scale: number; x: number; y: number }
export const FIT: View = { scale: 1, x: 0, y: 0 };
export const MAX_SCALE = 4;

/** Amplía dejando quieto el punto bajo los dedos (medido desde el centro) y sin sacar la foto de la vista. */
export function zoomAt(v: View, scale: number, px: number, py: number, box: { w: number; h: number }): View {
  const next = Math.min(MAX_SCALE, Math.max(1, scale));
  const k = next / v.scale;
  return clampView({ scale: next, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, box);
}
export function clampView(v: View, box: { w: number; h: number }): View {
  if (v.scale <= 1) return FIT;
  const mx = (box.w * (v.scale - 1)) / 2;
  const my = (box.h * (v.scale - 1)) / 2;
  return { scale: v.scale, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}
