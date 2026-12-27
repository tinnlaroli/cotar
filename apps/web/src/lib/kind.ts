const KINDS = [
  ['roof', /techo|azotea|losa|cubierta/], ['proof', /impermeab|gotera|humedad/], ['door', /entrada|puerta|porton|fachada/],
  ['paint', /pint/], ['clean', /limpi/], ['water', /plom|tuberia|agua|drenaje|gas\b/], ['power', /electri|\bluz\b|cable|contacto/],
  ['kitchen', /cocina/], ['bath', /bano|regadera/], ['bed', /cuarto|recamara|habitacion|dormitorio/],
  ['floor', /piso|loseta|azulejo/], ['wall', /pared|muro|barda|yeso/], ['garden', /patio|jardin/],
  ['shop', /local|negocio|tienda|oficina/], ['building', /departamento|depto|edificio/], ['house', /casa/],
] as const;
export type Kind = (typeof KINDS)[number][0];

/** Qué es una obra o etapa según el nombre que le puso la persona; null si no se reconoce. */
export function kindOf(name: string): Kind | null {
  const plain = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  return KINDS.find(([, words]) => words.test(plain))?.[0] ?? null;
}
