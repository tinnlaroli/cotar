# Pantallas y componentes

## Mapa

```mermaid
flowchart LR
  L[Entrar con código] --> G[Primera vez guiada]
  G --> H[Tus obras]
  H --> A[Agregar foto]
  A --> U
  H --> P[Obra]
  H --> T[Papelera]
  P --> E[Etapa]
  P --> K[Compras]
  E --> K
  P --> S[Sheet de compartir]
  E --> U[Sheet de subida]
  E --> D[Detalle de foto]
  E --> C[Comparador]
  S -. enlace .-> V[Vista pública]
```

## Reglas visuales

- La foto manda: fondo `--bg-canvas`, tarjetas `--bg-surface`, borde de 1 px y sin sombras pesadas ni filtros.
- Verde de marca para una sola acción principal por pantalla.
- Objetivos táctiles de 44×44 px como mínimo; acciones frecuentes en la mitad inferior, con `env(safe-area-inset-bottom)`.
- Quicksand 600–700 en títulos y nombres; Manrope 400–600 en lo demás; `.tabular` en fechas, folios y conteos.

### Contraste de la paleta (medido)

| Color | Sobre blanco | Sobre canvas | Uso |
|---|---|---|---|
| `--text-primary` | 15.8 | 14.9 | Todo el texto |
| `--text-muted` | 6.2 | 5.8 | Texto secundario |
| `--brand-primary` | 6.3 | 6.0 | Texto, íconos y botones con texto blanco |
| `--accent-before` | 3.1 | **2.9** | Solo relleno, con texto `--text-primary` encima (5.2) |
| `--accent-selected` | **2.5** | **2.3** | Solo relleno, con texto `--text-primary` encima (6.4) |

WCAG AA pide 4.5 en texto y 3 en íconos. Los dos acentos **no sirven como color de texto ni de ícono suelto**: van como etiqueta rellena y siempre acompañados de palabra o forma. Los tokens quedan intactos.

## 0. Primera vez guiada (`/empezar`)

Se abre sola una vez, cuando la cuenta no tiene obras; se puede saltar. También es la única forma de crear una obra: la abren `+ Obra` y Ayuda, sin la bienvenida si ya hay otras.

1. "¿Qué estás arreglando?" 2. "¿Qué parte va primero?" 3. "Guarda una foto de cómo está hoy".

- Una pregunta por pantalla, botones grandes y opción de escribir otro nombre. Tocar una opción avanza.
- Nada se crea hasta el paso 3. Volver a cambiar una respuesta corrige la misma obra, no crea otra.
- Termina mostrando la foto con "Tu foto ya está guardada", solo después de verificarla.

## 0b. Ayuda

"Ayuda" está escrito en el encabezado, no solo con un ícono. Abre preguntas con pasos e ilustración, y muestra primero la que corresponde a la pantalla actual.

## 1. Tus obras

```text
┌──────────────────────────────┐
│ Cotar                    (M) │
│ Tus obras                │
│ ┌──────────────────────────┐ │
│ │      [ foto portada ]    │ │
│ │ Casa Centro              │ │
│ │ 3 de 6 etapas · 84 fotos │ │
│ │ ▓▓▓▓▓▓▓░░░░░░░           │ │
│ │ ✓ Todo respaldado        │ │
│ └──────────────────────────┘ │
│              [+ Proyecto]    │
└──────────────────────────────┘
```

- **Progreso:** etapas terminadas entre etapas totales. Se muestra el conteo, no solo la barra.
- **Portada:** la foto destacada más reciente; si no hay, la más reciente.
- **Vacío:** "Empieza con tu primera obra. Te guiamos en tres pasos hasta guardar tu primera foto." → `Empezar paso a paso`.
- **Agregar foto:** botón fijo abajo. Propone la última etapa usada y deja cambiarla.
- **Nueva obra:** `+ Obra` abre los mismos tres pasos de la guía. La ubicación y las demás etapas se agregan dentro de la obra.

## 2. Proyecto

Encabezado con nombre, ubicación, progreso y `Compartir`. Debajo, la lista de etapas con estado, conteo y miniatura; *(pendiente)* se reordenan con arrastre o con "Subir / Bajar" del menú, que también sirve para teclado y lector de pantalla.

**Descargar obra** (menú `⋯`): muestra "84 fotos · 260 MB", permite elegir toda la obra o una etapa, y avisa "Incluye tus fotos privadas y puede contener la ubicación donde se tomaron". Sugiere usar Wi-Fi.

## 3. Etapa

```text
┌──────────────────────────────┐
│ ‹ Casa Centro             ⋯  │
│ Techo                        │
│ (Por iniciar)(•En proceso)(Terminada)
│ Notas: Falta sellar esquina… │
│ ┌ Comparar ────────────────┐ │
│ │  ANTES     ◂|▸   DESPUÉS │ │
│ └──────────────────────────┘ │
│ Antes 12 | Durante 30 | Después 8
│ ┌────┐┌────┐┌────┐           │
│ │ ★  ││    ││ 🔒 │           │
│ └────┘└────┘└────┘      (+)  │
└──────────────────────────────┘
```

- **Pestañas:** conservan su posición de scroll y quedan en la URL (`?tab=despues`).
- **Estado:** cambia al instante y se revierte con aviso si falla.
- **Notas:** se guardan al salir del campo, con "Guardado" visible.
- **Compras:** tarjeta con el total y la cantidad de compras de la etapa.
- **Selección múltiple** *(pendiente)* (mantener presionado o `Seleccionar`): destacar, hacer privada, cambiar tipo, enviar a papelera. Al elegir dos fotos aparece `Comparar`.
- **Papelera:** aviso con `Deshacer`, sin diálogo de confirmación, porque hay 30 días para recuperar.
- **Vacío por pestaña:** en Antes, "Toma fotos antes de empezar. Después ya no se podrá."

## 4. Comparador

- El control es un `input type="range"` nativo superpuesto: funciona con dedo, teclado y lector de pantalla.
- El "Antes" se recorta con `clip-path`; no se redibuja nada.
- Ambas fotos usan el marco de la primera con `object-fit: cover`. Si la proporción difiere más de 10 %, se ofrece `Ver completas` lado a lado.
- `touch-action: pan-y`, para poder seguir bajando la página.
- Cada lado muestra etiqueta y fecha.

## 5. Sheet de subida

```text
┌──────────────────────────────┐
│ ─────                        │
│ Agregar 8 fotos a Techo      │
│ (Antes) (•Durante) (Después) │
│ ┌───┐ 14 dic 2026, 10:32     │
│ │   │ Fecha de la cámara  ✎  │
│ └───┘ Descripción (opcional) │
│ ┌───┐ 20 dic 2026, 18:01     │
│ │   │ Fecha del archivo ·    │
│ └───┘ revísala            ✎  │
│ Aplicar una fecha a todas    │
│ [ Subir 8 fotos ]            │
└──────────────────────────────┘
```

- **A la vista:** la foto, de cuándo es y `Guardar foto`. Fecha y descripción quedan en `Cambiar fecha o descripción`, como en el dibujo.
- Desde la etapa, el tipo arranca en la pestaña abierta; desde el inicio, según el avance de la etapa.
- Una foto con fecha dudosa (WhatsApp) pregunta si es correcta. Con varias se avisa y se pueden revisar después. Recién tomada con la cámara no se pregunta.
- Repetidas: "2 fotos ya están en Techo" con `Omitir` y `Subir de todos modos`. Si están en la papelera, ofrece `Restaurar`.
- Tres subidas simultáneas; cada foto falla o se reintenta por separado.
- El sheet se puede minimizar, pero en el MVP la app debe seguir abierta. Se avisa: "Mantén Cotar abierta hasta terminar". iOS no permite confiar en subidas en segundo plano.

### Indicador de respaldo

| Estado | Texto | Cuándo |
|---|---|---|
| En cola | En espera | Aún no sale del teléfono |
| Subiendo | Subiendo 45 % | En camino a Cloudinary |
| Verificando | Comprobando que llegó bien | Falta que la API confirme |
| Respaldada | ✓ Guardada en Techo | La API comprobó el archivo en Cloudinary |
| Reducida | ✓ Guardada en Techo, en tamaño reducido | `is_original = false` |
| Error | No se subió · Reintentar | |

Solo los dos estados con ✓ cuentan como respaldo. Al terminar **todas**: "Tus 8 fotos ya están guardadas. Conserva también las fotos en tu teléfono: aún falta la segunda copia." Solo el panel de cuenta dice "Ya puedes borrarlas de tu teléfono", y solo si **todas** tienen segunda copia; si alguna quedó reducida, lo avisa. Cotar nunca borra fotos del teléfono.

## 6. Detalle de foto

Foto a pantalla completa, fecha con su origen, descripción, tipo, `Destacada para reporte`, `Privada`, `Descargar original` y `Enviar a papelera`. Muestra "Tomada" y "Subida" por separado.

- **Gestos:** deslizar cambia de foto, pellizcar o tocar dos veces amplía y bajar cierra. Con teclado, flechas y Escape.
- **Editar:** descripción, fecha, momento, etapa y privada. Solo se envía lo que cambió; así una fecha de cámara no pasa a "editada" sin querer.
- **Borrar** cierra el visor para que `Deshacer` quede a la vista.
- **Descargar original** usa una dirección que caduca en 5 minutos.

## 6b. Compras

Catálogo de materiales de la obra, agrupado por etapa con subtotales, filtro por etapa y buscador a partir de 6 compras. Cada compra guarda material, marca o color, cantidad, total pagado, tienda, fecha y una foto del material o recibo. Las que no tienen precio se avisan junto al total.

## 7. Sheet de compartir

```text
┌──────────────────────────────┐
│ Compartir Casa Centro        │
│ Enlace activo          [ ⬤ ] │
│ Quien tenga el enlace verá   │
│ 76 fotos. 8 privadas ocultas │
│ cotar.app/s/3f9a…   [Copiar] │
│ Caduca: Nunca ▾              │
│ Ver como invitado            │
│ Regenerar enlace             │
└──────────────────────────────┘
```

- Apagado por defecto. Antes de activarlo se muestra cuántas fotos quedarán visibles.
- Informa: "Se verán la descripción del proyecto y los textos y fechas de las fotos. No se comparten tus notas ni la ubicación."
- **Cambiar por uno nuevo** sí pide confirmación: "El enlace anterior dejará de funcionar para quienes ya lo tienen."

## 8. Vista pública

Solo lectura, sin menú de la app ni inicio de sesión: nombre, descripción, etapas, galería y comparador. Con enlace inválido: "Este enlace ya no está disponible. Pide uno nuevo a quien te lo compartió."

## Componentes clave

| Componente | Props principales | Responsabilidad |
|---|---|---|
| `ProjectCard` | `summary` | Portada, progreso y conteos |
| `StageStatusControl` | `value, onChange` | Grupo de radio con tres estados |
| `PhotoGrid` | `photos, selection, onSelect` | Cuadrícula con carga diferida |
| `PhotoViewer` | `photos, index, onIndex, actions` | Gestos y pantalla completa; solo monta la foto visible y sus vecinas |
| `PurchaseSheet` | `purchase, stages` | Crear y editar compras, con reintento de la foto |
| `UploadSheet` | `stageId, defaultType` | Orquesta lectura, edición y cola |
| `useUploadQueue` | `stageId` | Estados, concurrencia y reintentos; en v2 persiste en IndexedDB |
| `BackupBadge` | `state` | Único lugar que decide el texto de respaldo |
| `TakenAtField` | `value, source, onChange` | Fecha editable y su origen |
| `BeforeAfterSlider` | `before, after, title` | Comparador; lo comparten la app y la vista pública |
| `ShareSheet` | `projectId` | Activar, copiar, caducar y regenerar |
| `BottomSheet` | `open, onClose, title` | `<dialog>` nativo: foco, Escape y fondo inerte |
| `EmptyState` | `title, body, action` | Guía cuando no hay contenido |

Cada pantalla define cuatro estados: cargando (esqueleto del tamaño final), vacío, error con reintento y sin conexión.

## Movimiento

El movimiento explica de dónde viene cada cosa; no decora. Dura menos de medio segundo y nunca retrasa un toque.

| Momento | Qué se mueve |
|---|---|
| Cambiar de pantalla | Avanza hacia la izquierda y regresa hacia la derecha; portada y títulos viajan a su nuevo lugar |
| Abrir o cerrar una foto | La miniatura crece hasta ser la foto grande, y de regreso |
| Cambiar de pestaña | La marca de color se desliza y las fotos entran por ese lado |
| Cargar | Esqueleto con brillo, visible solo si la espera se nota |
| Paneles | Suben y bajan; en el teléfono también se cierran arrastrando |
| Respaldo | La barra avanza y el ✓ se dibuja solo cuando el servidor confirmó |

- Los nombres `vt-*` de `index.css` solo valen durante una navegación (`html[data-nav]`) y no se repiten en una misma pantalla.
- Con "reducir movimiento" activado, los mismos cambios ocurren sin desplazamientos. Un navegador sin transiciones cambia de pantalla sin animar.

## Iconos y movimiento

- **Un solo paquete:** [Lucide](https://lucide.dev), por su trazo redondeado y porque solo se descargan los que se usan. El vocabulario está en `components/icons.tsx`; no se mezclan otros.
- **Solo icono** para lo que se reconoce sin leer: cerrar, regresar, compartir, más opciones, cantidad de fotos y avance. Siempre con nombre para lector de pantalla.
- **Icono con palabra** para lo principal y lo delicado: agregar foto, guardar, borrar, restaurar, ayuda.
- **El icono de una obra o etapa sale de su nombre** (`lib/kind.ts`): "Baño" muestra una tina, "Pintura" un rodillo. Si no se reconoce, un martillo.
- **Movimiento con motivo:** el comparador se mueve solo una vez para enseñar que se arrastra; el confeti aparece al terminar una etapa y con la primera foto; los totales llegan contando. Nada se repite sin fin, salvo una carga o subida en curso.
- **Con "reducir movimiento" activado** no hay confeti, conteos ni desplazamientos.
