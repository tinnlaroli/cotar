// Contratos de la API. Un solo esquema valida formulario, petición y respuesta.
import { z } from 'zod';

export const SUGGESTED_STAGES = [
  'Impermeabilización', 'Techo', 'Entrada', 'Cuartos', 'Limpieza', 'Pintura',
] as const;

export const UPLOAD_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
export const PHOTO_TYPES = ['BEFORE', 'PROGRESS', 'AFTER'] as const;
export const TAKEN_AT_SOURCES = ['EXIF', 'FILE', 'UPLOAD', 'MANUAL'] as const;
export const STAGE_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;

export const MIN_TAKEN_AT = Date.UTC(1990, 0, 1);
/** Margen para relojes adelantados y zonas horarias mal configuradas. */
export const FUTURE_TOLERANCE_MS = 24 * 60 * 60 * 1000;

const uuid = z.uuid();
const name = z.string().trim().min(1, 'Escribe un nombre.').max(120, 'Usa 120 caracteres o menos.');
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Revisa el correo.'));

// ── Entrada (estricta: un campo desconocido se rechaza) ──
export const requestCodeBody = z.strictObject({ email });
export const verifyCodeBody = z.strictObject({
  email,
  code: z.string().regex(/^\d{6}$/, 'El código tiene 6 dígitos.'),
  name: name.optional(),
});
export const updateMeBody = z.strictObject({ name });
export const createProjectBody = z.strictObject({
  name,
  description: optionalText(2000),
  location: optionalText(300),
  stages: z.array(name).max(30).optional(),
});
export const createStageBody = z.strictObject({ name });
/** En una edición, lo que no viene no cambia; un texto vacío borra el valor. */
const notEmpty = (v: object) => Object.values(v).some((x) => x !== undefined);
const EMPTY_PATCH = 'No hay nada que cambiar.';
export const updateProjectBody = z.strictObject({
  name: name.optional(), description: optionalText(2000), location: optionalText(300),
}).refine(notEmpty, EMPTY_PATCH);
export const updateStageBody = z.strictObject({
  name: name.optional(), status: z.enum(STAGE_STATUSES).optional(), notes: optionalText(10_000),
}).refine(notEmpty, EMPTY_PATCH);
export const createUploadsBody = z.strictObject({
  files: z.array(z.strictObject({
    clientId: z.string().min(1).max(64),
    mime: z.enum(UPLOAD_MIMES),
    bytes: z.int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    allowDuplicate: z.boolean().optional(),
  })).min(1).max(20),
});
const takenAt = z.iso.datetime({ offset: true }).refine((v) => {
  const t = Date.parse(v);
  return t >= MIN_TAKEN_AT && t <= Date.now() + FUTURE_TOLERANCE_MS;
}, 'La fecha debe estar entre 1990 y hoy.');
export const confirmUploadBody = z.strictObject({
  type: z.enum(PHOTO_TYPES),
  caption: optionalText(500),
  takenAt,
  takenAtSource: z.enum(TAKEN_AT_SOURCES),
  isPrivate: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isOriginal: z.boolean(),
});
export const updatePhotoBody = z.strictObject({
  type: z.enum(PHOTO_TYPES).optional(), caption: optionalText(500), takenAt: takenAt.optional(),
  isFeatured: z.boolean().optional(), isPrivate: z.boolean().optional(), stageId: uuid.optional(),
}).refine(notEmpty, EMPTY_PATCH);
export const createPairBody = z.strictObject({
  title: optionalText(120), beforePhotoId: uuid, afterPhotoId: uuid,
}).refine((v) => v.beforePhotoId !== v.afterPhotoId, 'Elige dos fotos distintas.');

const purchaseFields = {
  name,
  details: optionalText(500),
  quantity: z.number().positive('La cantidad debe ser mayor que cero.').max(999_999_999)
    .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-4, 'Usa hasta 3 decimales.').nullish(),
  unit: optionalText(20),
  totalCents: z.int().min(0).max(99_999_999_999).nullish(),
  store: optionalText(120),
  purchasedOn: z.iso.date().refine((v) => {
    const t = Date.parse(v);
    return t >= MIN_TAKEN_AT && t <= Date.now() + FUTURE_TOLERANCE_MS;
  }, 'La fecha debe estar entre 1990 y hoy.'),
};
export const createPurchaseBody = z.strictObject(purchaseFields);
export const updatePurchaseBody = z.strictObject({
  ...purchaseFields, name: name.optional(), purchasedOn: purchaseFields.purchasedOn.optional(), stageId: uuid.optional(),
}).refine(notEmpty, EMPTY_PATCH);
export const purchaseImageBody = z.strictObject({ uploadId: uuid });
/** `null` = sin caducidad. */
export const updateShareBody = z.strictObject({
  enabled: z.boolean(),
  expiresAt: z.iso.datetime().refine((v) => Date.parse(v) > Date.now(), 'La fecha debe ser futura.').nullish(),
});
export const deleteAccountBody = z.strictObject({ email });
export const exportQuery = z.strictObject({
  /** Zona horaria del teléfono, para que los nombres de archivo digan la hora local. */
  tz: z.string().max(64).refine((tz) => {
    try { return !!new Intl.DateTimeFormat('es-MX', { timeZone: tz }); } catch { return false; }
  }, 'Zona horaria desconocida.').default('America/Mexico_City'),
});
export const idParams = z.strictObject({ id: uuid });
export const listPhotosQuery = z.strictObject({
  type: z.enum(PHOTO_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});

// ── Salida (lo que no esté aquí se descarta antes de responder) ──
export const user = z.object({ id: uuid, name: z.string(), email: z.string() });
export const sessionResponse = z.object({ user });
export const meResponse = z.object({
  user,
  usage: z.object({ bytes: z.number(), limitBytes: z.number() }),
  maxUploadBytes: z.number(),
  /** `pending`: sin segunda copia. `reduced`: se achicaron antes de subir. */
  copies: z.object({ photos: z.number(), pending: z.number(), reduced: z.number() }),
});
export const projectSummary = z.object({
  id: uuid, name: z.string(), location: z.string().nullable(), createdAt: z.string(),
  stagesTotal: z.number(), stagesDone: z.number(), photosTotal: z.number(),
  coverUrl: z.string().nullable(),
});
export const projectsResponse = z.object({ items: z.array(projectSummary) });
export const stageSummary = z.object({
  id: uuid, name: z.string(), status: z.enum(STAGE_STATUSES),
  photosTotal: z.number(), coverUrl: z.string().nullable(),
});
/** `totalCents` suma solo las compras con precio; `unpriced` dice cuántas faltan. */
const purchaseTotals = z.object({ count: z.number(), totalCents: z.number(), unpriced: z.number() });
export const projectDetail = z.object({
  id: uuid, name: z.string(), description: z.string().nullable(), location: z.string().nullable(),
  stages: z.array(stageSummary), purchases: purchaseTotals,
});
export const stageDetail = z.object({
  id: uuid, projectId: uuid, projectName: z.string(), name: z.string(), status: z.enum(STAGE_STATUSES),
  notes: z.string().nullable(), purchases: purchaseTotals,
  counts: z.object({ BEFORE: z.number(), PROGRESS: z.number(), AFTER: z.number() }),
});
export const photo = z.object({
  id: uuid, stageId: uuid, type: z.enum(PHOTO_TYPES), caption: z.string().nullable(),
  takenAt: z.string(), takenAtSource: z.enum(TAKEN_AT_SOURCES), uploadedAt: z.string(),
  isFeatured: z.boolean(), isPrivate: z.boolean(), isOriginal: z.boolean(),
  hasSecondCopy: z.boolean(),
  width: z.number(), height: z.number(), thumbUrl: z.string(), viewUrl: z.string(),
});
export const photosResponse = z.object({ items: z.array(photo), nextCursor: z.string().nullable() });
export const pair = z.object({
  id: uuid, stageId: uuid, title: z.string().nullable(), before: photo, after: photo,
});
export const pairsResponse = z.object({ items: z.array(pair) });
export const purchase = z.object({
  id: uuid, stageId: uuid, name: z.string(), details: z.string().nullable(),
  quantity: z.number().nullable(), unit: z.string().nullable(), totalCents: z.number().nullable(),
  store: z.string().nullable(), purchasedOn: z.string(),
  thumbUrl: z.string().nullable(), viewUrl: z.string().nullable(),
});
export const purchasesResponse = z.object({ items: z.array(purchase) });
export const TRASH_KINDS = ['project', 'stage', 'photo', 'purchase'] as const;
export const trashItem = z.object({
  kind: z.enum(TRASH_KINDS), id: uuid, name: z.string().nullable(), context: z.string().nullable(),
  deletedAt: z.string(), daysLeft: z.number(), thumbUrl: z.string().nullable(),
});
export const trashResponse = z.object({ items: z.array(trashItem) });
export const uploadTicket = z.object({
  clientId: z.string(), uploadId: uuid, uploadUrl: z.string(),
  fields: z.record(z.string(), z.string()),
});
export const duplicateInfo = z.object({
  clientId: z.string(), photoId: uuid, stageId: uuid, stageName: z.string(), inTrash: z.boolean(),
});
export const createUploadsResponse = z.object({
  uploads: z.array(uploadTicket), duplicates: z.array(duplicateInfo),
});
export const shareResponse = z.object({
  enabled: z.boolean(), url: z.string(), expiresAt: z.string().nullable(),
  publicPhotos: z.number(), privatePhotos: z.number(),
});
export const originalResponse = z.object({ url: z.string(), expiresAt: z.string() });
export const exportSummary = z.object({
  photos: z.number(), bytes: z.number(), exportsLeft: z.number(),
  stages: z.array(z.object({ id: uuid, name: z.string(), photos: z.number(), bytes: z.number() })),
});
/** Lo único que ve quien abre el enlace. Sin ids internos, ubicación, notas, compras ni fotos privadas. */
export const publicPhoto = z.object({
  ref: uuid, type: z.enum(PHOTO_TYPES), caption: z.string().nullable(), takenAt: z.string(),
  width: z.number(), height: z.number(),
});
export const publicProject = z.object({
  name: z.string(), description: z.string().nullable(),
  stages: z.array(z.object({
    name: z.string(), status: z.enum(STAGE_STATUSES), photos: z.array(publicPhoto),
    pairs: z.array(z.object({ title: z.string().nullable(), beforeRef: uuid, afterRef: uuid })),
  })),
});
export const errorResponse = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: z.string().optional() }),
});

export type PhotoType = (typeof PHOTO_TYPES)[number];
export type TakenAtSource = (typeof TAKEN_AT_SOURCES)[number];
export type StageStatus = (typeof STAGE_STATUSES)[number];
export type UploadMime = (typeof UPLOAD_MIMES)[number];
export type Photo = z.infer<typeof photo>;
export type PublicPhoto = z.infer<typeof publicPhoto>;
export type Pair = z.infer<typeof pair>;
export type Purchase = z.infer<typeof purchase>;
export type PurchaseInput = z.input<typeof createPurchaseBody>;
export type TrashItem = z.infer<typeof trashItem>;
export type TrashKind = (typeof TRASH_KINDS)[number];
export type StageDetail = z.infer<typeof stageDetail>;
export type ProjectSummary = z.infer<typeof projectSummary>;
export type UploadTicket = z.infer<typeof uploadTicket>;
export type DuplicateInfo = z.infer<typeof duplicateInfo>;
export type ConfirmUpload = z.infer<typeof confirmUploadBody>;
