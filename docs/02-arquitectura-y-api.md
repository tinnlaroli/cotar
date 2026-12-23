# Arquitectura y contrato de API

## Stack

| Capa | Elección | Motivo |
|---|---|---|
| Web | React + Vite + TypeScript + Tailwind CSS v4, service worker propio | Lo pedido |
| Datos en cliente | TanStack Query | Caché, reintentos y estados de carga sin código propio |
| API | Node + Fastify + TypeScript | Validación por esquema en entrada y salida; mismo lenguaje que la web |
| Contratos | Zod en `packages/shared` | Un solo esquema valida formulario, petición y respuesta |
| Base | PostgreSQL 15+ con SQL parametrizado (`pg`) | El aislamiento vive en la base (RLS), no en un ORM |
| Fotos | Cloudinary, tipo de entrega `authenticated` | Ver "Fotos", abajo |

La API sirve también los archivos de la web: **un solo origen**. Eso evita CORS y permite cookies `__Host-` con `SameSite`.

## Carpetas

```text
cotar/
├─ apps/
│  ├─ web/
│  │  ├─ public/                   # íconos y manifest
│  │  └─ src/
│  │     ├─ app/                   # router, proveedores, límites de error
│  │     ├─ styles/index.css       # tokens + @theme de Tailwind v4
│  │     ├─ components/            # Button, BottomSheet, Tabs, EmptyState, Toast
│  │     ├─ lib/                   # cliente HTTP, fechas, registro del service worker
│  │     └─ features/
│  │        ├─ auth/               # LoginPage, CodeInput
│  │        ├─ projects/           # HomePage, ProjectCard, ProjectPage
│  │        ├─ stages/             # StagePage, StageStatusControl, StageNotes
│  │        ├─ photos/             # PhotoGrid, PhotoDetail, TrashPage
│  │        ├─ upload/             # UploadFab, UploadSheet, exif.ts, compress.ts, queue.ts
│  │        ├─ compare/            # BeforeAfterSlider, PairEditor
│  │        ├─ share/              # ShareSheet
│  │        └─ public-share/       # PublicSharePage (carga aparte, sin código de sesión)
│  └─ api/
│     └─ src/
│        ├─ server.ts              # cabeceras, límites, manejador de errores
│        ├─ config.ts              # valida variables de entorno al arrancar
│        ├─ db/                    # un pool por rol; withUser(userId, fn)
│        ├─ modules/               # auth, projects, stages, photos, uploads, pairs
│        ├─ public/                # /api/public/*: usa solo el pool cotar_public
│        ├─ integrations/          # cloudinary.ts, mailer.ts
│        └─ jobs/                  # purge.ts
├─ packages/shared/                # esquemas Zod y tipos
├─ db/                             # migraciones y pruebas (ya incluidas)
├─ docs/
└─ .github/workflows/              # controles de docs/04-seguridad.md
```

Regla de dependencias, verificada con lint: `api/src/public` no puede importar de `modules/` ni usar otro pool que no sea el público.

### Tokens en Tailwind v4

```css
@import "tailwindcss";

:root {
  --bg-canvas: #FAF8F4;
  --bg-surface: #FFFFFF;
  --border-subtle: #E3DFD7;
  --text-primary: #1E2421;
  --text-muted: #5B635E;
  --brand-primary: #2D6B4A;
  --accent-before: #C98268;
  --accent-selected: #C8A030;
}

@theme inline {
  --color-canvas: var(--bg-canvas);
  --color-surface: var(--bg-surface);
  --color-subtle: var(--border-subtle);
  --color-ink: var(--text-primary);
  --color-muted: var(--text-muted);
  --color-brand: var(--brand-primary);
  --color-before: var(--accent-before);
  --color-selected: var(--accent-selected);
  --font-display: "Quicksand Variable", sans-serif;
  --font-body: "Manrope Variable", sans-serif;
}

@utility tabular { font-variant-numeric: tabular-nums; }
```

Las fuentes se sirven desde el propio dominio (`@fontsource-variable/*`): funcionan sin señal y no agregan un tercero a la CSP.

## Identidad en la base

Cada petición autenticada corre en una transacción:

```ts
export async function withUser<T>(userId: string, fn: (tx: PoolClient) => Promise<T>) {
  const tx = await appPool.connect();
  try {
    await tx.query('BEGIN');
    await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (e) {
    await tx.query('ROLLBACK');
    throw e;
  } finally {
    tx.release();
  }
}
```

No se hacen llamadas a Cloudinary dentro de la transacción: retendrían la conexión.

| Pool | Rol | Quién lo usa |
|---|---|---|
| `appPool` | `cotar_app` | Rutas con sesión |
| `publicPool` | `cotar_public` | `/api/public/*` |
| `systemPool` | `cotar_system` | Login, validar sesión y purga |

## Fotos: por qué `authenticated`

Con la entrega pública normal de Cloudinary, quien recibe `.../w_1600/.../foto.jpg` puede quitar la transformación y bajar el **original, con el GPS de la casa**. Además, revocar el enlace no serviría: las imágenes seguirían abiertas.

- **Dueño con sesión:** la API devuelve URLs firmadas de dos tamaños. La firma cubre la transformación, así que no permite llegar al original.
- **Enlace público:** las imágenes pasan por la API, que revisa el token en cada petición. Revocar o marcar como privada corta el acceso; una copia en la caché del navegador dura como máximo 5 minutos.
- **Original:** solo por `GET /photos/:id/original`, que genera una URL de descarga con caducidad de 5 minutos.

Tamaños: `c_limit,w_400,f_auto,q_auto` y `c_limit,w_1600,f_auto,q_auto`. Agregué `c_limit` a lo que pediste para no agrandar artificialmente fotos chicas.

**Riesgo aceptado:** las URLs firmadas del dueño no caducan (en Cloudinary eso requiere autenticación por token, sujeta al plan). Si el dueño copia una a mano, sigue abierta hasta que la foto se purgue. Se revisa en v2.

## Flujo de subida

```mermaid
sequenceDiagram
  participant W as PWA
  participant A as API
  participant C as Cloudinary
  W->>W: Leer EXIF, calcular SHA-256, validar tipo y tamaño, permitir editar fecha
  W->>A: POST /stages/:id/uploads (mime, bytes, sha256)
  A->>A: Revisar etapa, cuota, tipo y repetidas; crear public_id
  A-->>W: Parámetros firmados y lista de repetidas
  W->>C: Subida directa
  C-->>W: Resultado
  W->>A: POST /uploads/:id/confirm (fecha, tipo, descripción)
  A->>C: Consultar el recurso (Admin API)
  C-->>A: Formato, bytes, dimensiones
  A->>A: Comparar con lo declarado y guardar
  A-->>W: Foto respaldada
```

- **La firma cubre** `timestamp`, `public_id`, `type=authenticated`, `overwrite=false` y `allowed_formats=jpg,png,webp,heic,heif`. El cliente no elige ninguno.
- **El tamaño no se puede imponer en la firma.** Por eso se compara al confirmar; si excede lo declarado o el formato no coincide, la API destruye el archivo y responde `422`.
- **Confirmar es idempotente:** repetirlo tras perder señal devuelve la misma foto.
- **Subidas sin confirmar:** la tarea nocturna las elimina de Cloudinary y de `upload_intents`.
- **Límite por archivo:** `MAX_UPLOAD_BYTES`, según tu plan de Cloudinary (verificar en su consola). Si la foto lo supera, se comprime en el teléfono y se guarda `is_original = false`.

### Fotos repetidas

- El teléfono calcula el SHA-256 del archivo **antes** de comprimir. La API lo busca en todo el proyecto, incluida la papelera.
- Una repetida no recibe firma: vuelve en `duplicates` con su etapa. La persona elige `Omitir` (por defecto) o `Subir de todos modos`, que repite la petición con `allowDuplicate: true`.
- Si la existente está en la papelera, se ofrece `Restaurar`. **Nunca se presenta como respaldada**, porque se purgará.
- Repetidas dentro de la misma selección se detectan en el teléfono.
- **Límite:** solo reconoce archivos idénticos. La copia de WhatsApp de una foto es otro archivo y no se detecta.
- El hash lo declara el cliente: sirve para ahorrar espacio, no como prueba de integridad.

### Fecha de la foto

| Orden | Fuente | `taken_at_source` | Etiqueta |
|---|---|---|---|
| 1 | EXIF `DateTimeOriginal`, luego `CreateDate` | `EXIF` | Fecha de la cámara |
| 2 | `file.lastModified` | `FILE` | Fecha del archivo · revísala |
| 3 | Momento de la subida | `UPLOAD` | Sin fecha original · revísala |
| — | Editada por la persona | `MANUAL` | Fecha editada |

- El EXIF se lee **antes** de comprimir, porque comprimir en canvas lo elimina.
- Si existe `OffsetTimeOriginal` se respeta; si no, se interpreta en la zona horaria del teléfono.
- Una fecha futura o anterior a 1990 se descarta y se pasa a la siguiente fuente.
- El servidor no puede certificar una fecha que envía el cliente. La app ordena evidencia; no la certifica.

## Convenciones de la API

- Prefijo `/api`, JSON, fechas ISO 8601 en UTC.
- Sesión en cookie `__Host-cotar_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`).
- Toda petición que modifica datos exige `Origin` propio y `Content-Type: application/json`.
- Los esquemas de entrada son estrictos: un campo desconocido produce `400`.
- Un recurso ajeno responde `404`, igual que uno inexistente.
- Listas con cursor: `?limit=50&cursor=…` (máximo 100) → `{ items, nextCursor }`.
- Errores: `{ "error": { "code": "QUOTA_EXCEEDED", "message": "…", "requestId": "…" } }`.

## Endpoints

### Sesión

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /auth/code` | `{ email }` | `202` siempre, exista o no la cuenta |
| `POST /auth/verify` | `{ email, code, name? }` | `200 { user }` + cookie; `401`; `409 NAME_REQUIRED` si la cuenta es nueva y falta el nombre |
| `GET /me` | — | `{ user, usage: { bytes, limitBytes }, copies: { photos, pending, reduced } }` |
| `PATCH /me` | `{ name }` | `200` |
| `DELETE /me` | `{ email }` | `204`. Todo a la papelera, enlaces apagados y sesiones cerradas; se borra a los 30 días. Entrar antes lo cancela |
| `POST /auth/logout` | — | `204` |
| `POST /auth/logout-all` | — | `204`, cierra todos los dispositivos |

Se usa un **código de 6 dígitos y no un enlace mágico**: en iPhone el enlace del correo abre Safari y la sesión no llega a la PWA instalada. Tampoco hay contraseñas que guardar.

### Proyectos y etapas

| Método y ruta | Cuerpo | Notas |
|---|---|---|
| `GET /projects` | — | Desde `project_summaries` |
| `POST /projects` | `{ name, description?, location?, stages?: string[] }` | `stages` crea las etapas iniciales |
| `GET /projects/:id` | — | Incluye etapas y conteos |
| `PATCH /projects/:id` | `{ name?, description?, location? }` | |
| `DELETE /projects/:id` | — | A la papelera |
| `POST /projects/:id/restore` | — | |
| `POST /projects/:id/stages` | `{ name }` | Se agrega al final |
| `PUT /projects/:id/stages/order` *(pendiente)* | `{ stageIds: uuid[] }` | Debe traer todas las etapas activas |
| `GET /stages/:id` | — | |
| `PATCH /stages/:id` | `{ name?, status?, notes? }` | |
| `DELETE /stages/:id` · `POST /stages/:id/restore` | — | |

### Compras de materiales

| Método y ruta | Cuerpo | Notas |
|---|---|---|
| `GET /projects/:id/purchases` | — | Todas las de la obra; la web filtra y suma por etapa |
| `POST /stages/:id/purchases` | `{ name, details?, quantity?, unit?, totalCents?, store?, purchasedOn }` | `201` con la compra |
| `PATCH /purchases/:id` | Los mismos campos y `stageId` | |
| `POST /purchases/:id/image` | `{ uploadId }` | Foto del material o recibo; usa la misma subida firmada y verificada |
| `DELETE /purchases/:id` · `POST /purchases/:id/restore` | — | |

- El dinero viaja en centavos enteros (MXN). Sin precio es `null`, no `0`.
- La compra se guarda antes que su foto: si la foto falla, la compra no se pierde.
- Las compras nunca salen por el enlace público.

### Fotos

| Método y ruta | Cuerpo | Notas |
|---|---|---|
| `GET /stages/:id/photos?type=BEFORE` | — | Con cursor |
| `POST /stages/:id/uploads` | `{ files: [{ clientId, mime, bytes, sha256, allowDuplicate? }] }` | Máximo 20 por petición |
| `POST /uploads/:id/confirm` | `{ type, caption?, takenAt, takenAtSource, isPrivate?, isFeatured?, isOriginal }` | `201`; `409` si aún no llega a Cloudinary; `422` si no coincide |
| `PATCH /photos/:id` | `{ type?, caption?, takenAt?, isFeatured?, isPrivate?, stageId? }` | Cambiar `takenAt` fija `MANUAL` en el servidor |
| `GET /photos/:id/original` | — | `{ url, expiresAt }` |
| `DELETE /photos/:id` · `POST /photos/:id/restore` | — | |
| `GET /trash` | — | Con días restantes |

Mover una foto que forma parte de un par responde `409 PHOTO_IN_PAIR`.

Respuesta de `POST /stages/:id/uploads`:

```json
{
  "uploads": [{
    "clientId": "local-1",
    "uploadId": "0b6f…",
    "uploadUrl": "https://api.cloudinary.com/v1_1/<cloud>/image/upload",
    "fields": {
      "api_key": "…",
      "timestamp": 1782000000,
      "public_id": "9f1c…",
      "type": "authenticated",
      "overwrite": "false",
      "allowed_formats": "jpg,png,webp,heic,heif",
      "signature": "…"
    }
  }],
  "duplicates": [{
    "clientId": "local-2", "photoId": "…", "stageId": "…",
    "stageName": "Techo", "inTrash": false
  }]
}
```

`api_key` no es secreta; `api_secret` nunca sale de la API.

Una foto en las respuestas (sin `url`, `cloudinary_public_id` ni `public_ref`):

```json
{
  "id": "…", "stageId": "…", "type": "AFTER", "caption": "Segunda capa",
  "takenAt": "2026-12-20T16:05:00Z", "takenAtSource": "EXIF",
  "uploadedAt": "2026-12-22T21:10:00Z",
  "isFeatured": true, "isPrivate": false, "isOriginal": true,
  "width": 4032, "height": 3024,
  "thumbUrl": "https://res.cloudinary.com/…", "viewUrl": "https://res.cloudinary.com/…"
}
```

### Descargar la obra en ZIP

| Método y ruta | Notas |
|---|---|
| `GET /projects/:id/export/summary` | `{ photos, bytes, exportsLeft, stages: [{ id, name, photos, bytes }] }`, para avisar el tamaño |
| `GET /projects/:id/export?tz=` | ZIP de toda la obra; `tz` pone la hora local en los nombres |
| `GET /stages/:id/export` | ZIP de una etapa; recomendado si la obra es grande |

```text
Casa Centro/
├─ 01 Techo/
│  ├─ Antes/2026-12-14_1032_001.jpg
│  ├─ Proceso/
│  └─ Después/
│  └─ Compras/      # fotos de recibos
├─ 02 Pintura/
├─ fotos.csv        # archivo, etapa, tipo, fecha y su origen, descripción
├─ compras.csv      # solo si hay compras
└─ faltantes.txt    # solo si alguna foto no se pudo leer
```

- Solo para el dueño. Incluye las privadas y excluye la papelera. Lleva los **originales, que pueden contener GPS**: la app lo avisa.
- La API lee de Cloudinary una foto a la vez y la transmite sin guardarla en disco ni comprimirla. Usa ZIP64 para superar 4 GB.
- La consulta a la base termina antes de empezar a transmitir.
- Cada original se compara con el tamaño y el SHA-256 guardados. Si una foto falla tras los reintentos, se anota en `faltantes.txt`; el ZIP no se presenta como completo sin decirlo.
- Los nombres se limpian (`/`, `\`, `..`, caracteres de control) para evitar rutas maliciosas. En el CSV, las celdas que empiezan con `=`, `+`, `-` o `@` se neutralizan.
- Consume ancho de banda de Cloudinary: bajar 3 GB gasta unos 3 créditos del plan gratis.

### Comparaciones

| Método y ruta | Cuerpo |
|---|---|
| `GET /stages/:id/pairs` | — |
| `POST /stages/:id/pairs` | `{ title?, beforePhotoId, afterPhotoId }` |
| `PATCH /pairs/:id` *(pendiente)* | `{ title }` |
| `DELETE /pairs/:id` | Borra el par, no las fotos |

### Compartir (dueño)

| Método y ruta | Cuerpo | Efecto |
|---|---|---|
| `GET /projects/:id/share` | — | `{ enabled, url, expiresAt, publicPhotos, privatePhotos }` |
| `PUT /projects/:id/share` | `{ enabled, expiresAt? }` | Activa o revoca; sin `expiresAt` no caduca |
| `POST /projects/:id/share/rotate` | — | Token nuevo; el anterior deja de funcionar |

### Pública

| Método y ruta | Respuesta |
|---|---|
| `GET /public/share/:token` | Resultado de `share.get_project` |
| `GET /public/share/:token/photos/:ref/:size` | Imagen; `size` es `thumb` o `view` |

- No existe, revocado, caducado o token mal formado: **mismo `404`**.
- **No se publican:** ids internos, dueño, ubicación, notas de etapa ni fotos privadas o en papelera.
- Proyecto con `Cache-Control: no-store`; imágenes con `private, max-age=300`. Ambas con `Referrer-Policy: no-referrer` y `X-Robots-Tag: noindex, nofollow`.
- El token se reemplaza por `[redacted]` en los registros.
- El proxy arma la URL con host fijo y tamaño de lista cerrada; nunca recibe una URL del cliente.

### Lo que se comprobó en la cuenta real

- Las URLs de vista usan la firma corta de Cloudinary (SHA-1, 8 caracteres). La larga (SHA-256) respondió `401` en esta cuenta.
- Quitar la firma, cambiar la transformación o pedir el original con esa firma responde `401`. Las vistas salen sin EXIF.
- Con el backup activo, una foto borrada sigue respondiendo `200` en la Admin API, con `placeholder: true` y 0 bytes. La API la trata como inexistente.

## Purga nocturna

1. Obtener `app.purgeable_photo_ids()` y `app.purgeable_purchase_ids()`: más de 30 días desde que se borró la foto, su etapa o su proyecto.
2. Destruir en Cloudinary con `invalidate=true`. "No encontrado" cuenta como éxito.
3. Solo entonces borrar la fila. Si algo falla entre 2 y 3, la siguiente corrida lo repite sin daño.
4. Borrar etapas y proyectos vencidos, intentos sin confirmar, sesiones y códigos caducados.

La base rechaza purgar antes de 30 días aunque la tarea tenga un error. Corre un minuto después de arrancar y cada 24 h, porque un servidor gratuito se duerme.

## Segunda copia

`npm run copia` guarda en una carpeta fuera de Cloudinary los originales y un `datos-AAAA-MM-DD.json` con usuarios, obras, etapas, fotos, compras y comparaciones.

- Comprueba tamaño y SHA-256 antes de marcar `photos.copied_at`. Si el archivo desaparece de la carpeta, deja de contar como copiado en la siguiente corrida.
- Nunca borra de la carpeta: si la base se dañara, sería la única copia. Por eso puede conservar fotos ya purgadas.
- `npm run restaurar` exige una base migrada y vacía. Vuelve a subir a Cloudinary solo lo que falte, con el mismo identificador.
- En producción se ejecuta desde una computadora con `DATABASE_URL_ADMIN` y las claves de Cloudinary de ese entorno. Hay que correrlo a mano o programarlo; el servidor gratuito no tiene disco propio.

## PWA

`apps/web/sw.js` guarda la interfaz compilada y nada más. La lista de archivos y la versión las genera `vite.config.ts`, sin dependencia adicional. Solo se registra en la versión compilada, no en `npm run dev`.
