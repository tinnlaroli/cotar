# Contexto del producto

## Qué es

Cotar es una app web para guardar, ordenar y comparar las fotos de una remodelación o construcción. Se usa sobre todo desde el teléfono y se puede instalar como app.

## El problema

Las fotos de una obra terminan mezcladas en el carrete y en chats: sin orden, con fechas poco confiables y ocupando espacio. Cuando hacen falta, para mostrar el avance, reclamar una garantía o recordar por dónde pasa una tubería, cuesta encontrarlas.

## Para quién

- **Hoy:** quien remodela su casa o supervisa la obra de un familiar, aunque no se lleve bien con la tecnología. La referencia es que una persona de 60 años pueda guardar una foto sin ayuda.
- **Más adelante:** arquitectos, contratistas y administradores con varias obras y clientes.

## Qué resuelve

1. **Ordenar:** obras divididas en etapas, con fotos de Antes, Durante y Después, avance, notas y compras.
2. **Respaldar:** la foto se marca como guardada solo cuando el servidor comprobó que llegó a la nube.
3. **Comparar:** un deslizador entre dos fotos del mismo lugar.
4. **Mostrar:** un enlace de solo lectura que caduca, se cambia o se apaga.
5. **Llevarse todo:** un ZIP con los originales y una segunda copia fuera de la nube.

## Principios

- **No prometer de más.** Cotar no sugiere borrar fotos del teléfono hasta que todas tienen segunda copia, y no presenta un total de compras como completo si faltan precios.
- **Lo privado sigue privado.** El enlace público no muestra notas, compras, ubicación ni fotos privadas, y las imágenes salen sin GPS.
- **Todo se puede deshacer.** Lo borrado se recupera durante 30 días.
- **Una pregunta a la vez.** Pocas opciones, una acción principal por pantalla y palabras de uso diario.
- **Iconos que ayudan.** Sustituyen palabras cuando se reconocen sin leer; las acciones principales conservan su nombre.

## Identidad

- **Color:** terracota para el antes, verde para el después y dorado para lo elegido. Terracota y dorado solo se usan como relleno: como texto no alcanzan contraste.
- **Letra:** Quicksand en títulos y Manrope en el resto.
- **Logo:** una C partida, como el comparador ([`marca/a.svg`](marca/a.svg)).
- **Iconos:** [Lucide](https://lucide.dev), sin mezclar otros paquetes.

## Decisiones que dan forma al producto

| Decisión | Motivo |
|---|---|
| Código de 6 dígitos por correo | No hay contraseñas que recordar ni que guardar, y funciona en la app instalada en iPhone |
| Originales protegidos en Cloudinary; imágenes públicas a través de la API | El original puede llevar GPS, y apagar un enlace debe surtir efecto |
| Aislamiento por cuenta dentro de la base (RLS) | Protege los datos aunque falle la API |
| Web y API en un solo origen | Menos superficie de ataque y cookies más estrictas |
| Compras aparte del enlace público | Los gastos son privados |
| Servicios con plan gratuito | Permite validar la idea antes de gastar |

## Estado

El MVP está publicado en https://cotar.onrender.com. El registro no está abierto: solo entran los correos autorizados.

Falta probarlo a fondo en teléfonos reales, observar a una persona mayor usándolo y validar el aviso de privacidad con una persona abogada. El detalle y lo que sigue están en el [plan](05-plan.md).
