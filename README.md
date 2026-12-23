# Cotar

PWA para archivar, ordenar y comparar fotos de remodelaciones y obras.

**Estado:** Sprints 1 y 2 construidos y probados en local. Falta publicarlo y probarlo en teléfonos reales.

## Usarlo en esta computadora

Requiere Node 24 y el archivo `.env` con las claves de Cloudinary (ver `.env.example`). No necesita Docker.

```powershell
npm install
```

```powershell
npm run dev
```

Abre http://localhost:5173. El código para entrar aparece en la terminal, no por correo. La base local vive en `.data/`.

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas de API, base y subida, con PostgreSQL real desechable |
| `npm run typecheck` · `npm run lint` | Tipos y reglas de código |
| `npm run build` · `npm start` | Compila la web y sirve todo desde la API |

## Documentos

| Entregable | Archivo |
|---|---|
| Contexto y decisiones | [`00-contexto.md`](docs/00-contexto.md) |
| 1. Esquema PostgreSQL | [`000_roles.sql`](db/migrations/000_roles.sql), [`001_init.sql`](db/migrations/001_init.sql), [`002_compras.sql`](db/migrations/002_compras.sql), [pruebas](db/tests/security_test.sql) |
| 2. Arquitectura y API | [`02-arquitectura-y-api.md`](docs/02-arquitectura-y-api.md) |
| 3. Pantallas y componentes | [`03-pantallas.md`](docs/03-pantallas.md) |
| 4. Plan y corte a v2 | [`05-plan.md`](docs/05-plan.md) |
| Seguridad (SSDLC, OWASP) | [`04-seguridad.md`](docs/04-seguridad.md) |

## Modelo de datos

```mermaid
erDiagram
  users ||--o{ projects : posee
  projects ||--o{ stages : contiene
  stages ||--o{ photos : agrupa
  stages ||--o{ photo_pairs : compara
  photos ||--o{ photo_pairs : "antes / después"
  stages ||--o{ purchases : gasta
  users ||--o{ sessions : abre
  stages ||--o{ upload_intents : autoriza
```

Se conservaron todas las columnas pedidas. Las añadidas están marcadas con `[+]` y su motivo en `001_init.sql`.

## Probar la base a mano

`npm test` ya lo hace. Para otra base:

Requiere PostgreSQL 15 o superior y una base vacía. Las pruebas revierten sus datos al terminar.

```powershell
psql -v ON_ERROR_STOP=1 -d cotar -f db/migrations/000_roles.sql -f db/migrations/001_init.sql -f db/migrations/002_compras.sql
```

```powershell
psql -v ON_ERROR_STOP=1 -d cotar -f db/tests/security_test.sql
```
