<div align="center">

<img src="docs/marca/a.svg" alt="Logo de Cotar" width="96" />

# Cotar

**La historia de tu obra, en orden: qué había antes, qué se hizo y cómo quedó.**

App web para archivar, organizar y comparar las fotos de una remodelación o construcción.

[![CI](https://github.com/tinnlaroli/cotar/actions/workflows/ci.yml/badge.svg)](https://github.com/tinnlaroli/cotar/actions/workflows/ci.yml)
![Node 24](https://img.shields.io/badge/Node-24-2D6B4A)
![TypeScript](https://img.shields.io/badge/TypeScript-6-2D6B4A)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-2D6B4A)

</div>

## El problema

Las fotos de una obra terminan mezcladas en el carrete y en chats, sin fecha confiable ni contexto. Cotar las agrupa por etapa, conserva el original y permite ver el cambio en segundos.

## Funciones

| | |
|---|---|
| **Obras y etapas** | Avance, notas y fotos de Antes, Proceso y Después |
| **Comparador** | Deslizador entre dos fotos, con dedo, ratón o teclado |
| **Respaldo comprobado** | El ✓ aparece solo cuando el servidor verificó el archivo en la nube |
| **Fechas honestas** | Distingue la fecha de la cámara, la del archivo y la editada a mano |
| **Compras** | Materiales por etapa, con recibo, subtotales y total |
| **Fotos repetidas** | Avisa antes de gastar espacio |
| **Papelera** | 30 días para recuperar fotos, compras, etapas u obras completas |

**Estado:** los Sprints 1 y 2 están construidos y probados en local; el 3 está en desarrollo. Todavía no está publicada ni probada en teléfonos reales. El detalle está en el [plan](docs/05-plan.md).

## Arquitectura

```mermaid
flowchart LR
  W["Web<br/>React · Vite · Tailwind"] -->|JSON, mismo origen| A["API<br/>Fastify · Zod"]
  A -->|"un rol por superficie, RLS"| D[("PostgreSQL")]
  W -->|subida directa con firma| C["Cloudinary<br/>entrega autenticada"]
  A -->|verifica cada archivo| C
```

```text
apps/web          Interfaz
apps/api          API; en producción también sirve la web
packages/shared   Esquemas Zod que comparten ambas
db                Migraciones y pruebas de seguridad en SQL
docs              Diseño, seguridad y plan
```

## Empezar

**Requisitos:** [Node 24](https://nodejs.org) y una cuenta gratuita de [Cloudinary](https://cloudinary.com). No hace falta Docker ni instalar PostgreSQL.

1. Instala las dependencias:

   ```sh
   npm install
   ```

2. Copia `.env.example` como `.env` y llena las tres claves de Cloudinary.

3. Enciende la app:

   ```sh
   npm run dev
   ```

4. Abre http://localhost:5173 y escribe tu correo. En local, el código de acceso aparece en la terminal.

La base de datos local se guarda en `.data/`. Para apagar todo, pulsa <kbd>Ctrl</kbd>+<kbd>C</kbd>.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Base de datos, API y web en local |
| `npm test` | Pruebas de API, base y web, con un PostgreSQL real desechable |
| `npm run typecheck` | Revisa tipos |
| `npm run lint` | Revisa reglas de código |
| `npm run build` | Compila la web |
| `npm start` | Sirve la web compilada desde la API |
| `npm run migrate` | Aplica migraciones pendientes |

## Seguridad

- **Aislamiento en la base:** cada cuenta ve solo lo suyo mediante Row-Level Security, aunque falle la API.
- **Originales protegidos:** pueden contener GPS, así que las vistas se entregan sin metadatos y con firma.
- **Sin contraseñas:** código de un solo uso y sesión en cookie `HttpOnly`; en la base solo se guarda su hash.
- **Verificación en cada cambio:** tipos, lint, pruebas, dependencias y búsqueda de secretos.

El modelo de amenazas y los controles, junto con lo que falta verificar, están en [`docs/04-seguridad.md`](docs/04-seguridad.md).

## Documentación

- [Contexto y decisiones](docs/00-contexto.md)
- [Arquitectura y API](docs/02-arquitectura-y-api.md)
- [Pantallas y componentes](docs/03-pantallas.md)
- [Seguridad](docs/04-seguridad.md)
- [Plan de ejecución](docs/05-plan.md)

## Licencia

Repositorio privado. Todos los derechos reservados.
