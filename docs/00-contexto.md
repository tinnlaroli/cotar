# Contexto de la conversación de diseño (22 dic 2026)

Resumen para continuar en otra sesión. La transcripción completa está en `conversacion/2026-12-22-diseno-mvp.zip` (excluida de git). Toda la app vive en `C:\Users\Hp Martin\Documents\00_Dev\cotar`.

## Lo que se pidió

Diseñar y construir el MVP de **Cotar**, PWA mobile-first para gestión visual, archivo y comparación de remodelaciones y obras, con base escalable a SaaS multi-tenant. Requisito transversal: seguridad con SSDLC y OWASP.

- **Uso inmediato:** remodelaciones por etapas (Impermeabilización, Techo, Entrada, Cuartos, Limpieza, Pintura), respaldo en la nube para liberar el teléfono, evidencia para Infonavit y supervisión de obras de terceros.
- **Futuro:** arquitectos, contratistas, ingenieros civiles y administradores con varios proyectos y clientes.
- **Identidad cerrada, no cambiar:** los 8 tokens CSS (en `02-arquitectura-y-api.md`); Quicksand 600–700 en títulos; Manrope 400–600 en cuerpo, con `.tabular` en fechas, folios y conteos.
- **Estilo:** limpio, sobrio, Swiss/orgánico; botones de 44×44 px o más; estados vacíos con guía; indicador claro de respaldo.
- **MVP:** proyectos y etapas; fotos Antes/Proceso/Después con destacadas y privadas; comparador deslizable por pares; fecha EXIF con `exifr`, editable; subida firmada a Cloudinary; enlace público de solo lectura revocable; PWA y papelera. Agregados después por la persona: descarga de la obra en ZIP por etapa y detección de fotos repetidas.
- **Fase 2:** reporte PDF, cola offline con IndexedDB, cámara con superposición del "Antes".
- **Entregables:** esquema SQL, arquitectura y API, pantallas y componentes, plan de 3 sprints con corte a v2.

## Estado

- Los cuatro entregables y `04-seguridad.md` están escritos.
- Sprint 1 construido y probado en local contra PostgreSQL 18 y la cuenta real de Cloudinary. Falta publicarlo y probarlo en teléfonos.
- Sprint 2 construido y probado en local: comparador, visor, edición, papelera, avance, notas y compras. Lo que falta está en `05-plan.md`.
- Sprint 3 construido y probado en local: compartir, ZIP, segunda copia, purga, cuenta y PWA.
- Publicada en https://cotar.onrender.com con Neon, Resend y Cloudinary (`render.yaml`, `06-publicar.md`).
- Sencillez (26 dic 2026): primera vez guiada, `Agregar foto` desde el inicio, subida con detalles plegados, palabras más claras y ayuda ilustrada. Probado en local; falta observar a una persona mayor usándola.
- Código en el repositorio público `tinnlaroli/cotar`; el CI corre en cada envío.

## Confirmado por la persona

- Agregar al MVP la descarga en ZIP y la detección de repetidas (22 dic 2026).
- Sprint 2 con visor deslizable y un catálogo de compras de materiales por etapa (22 dic 2026).
- Quiere hosting gratuito. Propuesta sin confirmar: Render, Neon y Resend. La segunda copia va a una carpeta de su computadora; R2 queda como opción si quiere automatizarla.
- Ya abrió su cuenta de Cloudinary.
- Debe poder usarla alguien de 60 años. Pidió la guía y las mejoras de sencillez, **sin** agrandar la letra (26 dic 2026).

## Decisiones propuestas por Claude

Aprobadas por la persona al iniciar el Sprint 1 (22 dic 2026), junto con dos correcciones: no sugerir borrar fotos del teléfono hasta tener la segunda copia, y avisar que el enlace público muestra la descripción del proyecto y los textos y fechas de las fotos.

| Decisión | Motivo |
|---|---|
| Cloudinary `authenticated`; imágenes públicas por proxy de la API | Evita filtrar el original con GPS y hace efectiva la revocación |
| "Respaldada" solo tras verificar en Cloudinary | La persona borrará su copia confiando en ese aviso |
| Acceso con código de 6 dígitos por correo | Sin contraseñas; funciona en la PWA instalada en iPhone |
| Fastify, Zod y `pg`, en un solo origen | El backend no estaba definido |
| RLS y tres roles de base | Aislamiento aunque falle la API |
| Acentos solo como relleno | No alcanzan contraste para texto |
| Logo A, la C partida (`marca/a.svg`) | Es el antes y después; aceptado "más o menos", se puede afinar |
| Compras aparte del enlace público; sin precio no cuentan como $0 | Los gastos son privados y el total no debe engañar |
| Columnas `[+]` y tablas de soporte | Motivo en `001_init.sql` |

## Pendiente

- **De la persona:** abrir cuentas de Render, Neon y Resend para publicar; revisar qué pide Infonavit; validar el aviso de privacidad con una persona abogada.
- **Siguiente paso:** publicar, probar en teléfonos reales y cerrar las puertas de salida pendientes en `05-plan.md`.
