# Plan de ejecución

Cada sprint termina con algo usable en un teléfono real y solo se cierra si cumple su puerta de salida. Los sprints se definen por alcance, no por fechas.

## Sprint 1 · Entrar y respaldar

**Resultado:** subes fotos de una obra real y puedes comprobar que están a salvo.

- Monorepo, CI con los controles de seguridad, entornos de staging y producción.
- Migraciones, los tres pools y `withUser`.
- Acceso con código por correo.
- Crear proyecto con etapas sugeridas; Home y Proyecto básicos.
- Subida completa: EXIF, fecha editable, firma, Cloudinary, confirmación e indicador de respaldo.
- Detección de fotos repetidas al subir.

**Estado (22 dic 2026):** construido en local. Lo marcado se comprobó; lo demás requiere publicar o teléfonos reales.

**Puerta de salida**
- [x] `security_test.sql` corre en CI.
- [x] Una segunda cuenta recibe `404` en todos los endpoints con ids de la primera.
- [ ] 30 fotos desde un iPhone y un Android, incluida una HEIC y una de WhatsApp: fechas correctas o marcadas para revisar.
- [ ] Cortar la señal a media subida no duplica ni pierde fotos, y nunca muestra ✓ antes de tiempo. *(Pasa en pruebas simuladas; falta en teléfono.)*
- [x] Subir dos veces la misma foto avisa y no gasta espacio; una que está en la papelera no aparece como respaldada.
- [x] La URL de una foto sin su firma, o con otra transformación, no entrega la imagen.

## Sprint 2 · Organizar y comparar

**Resultado:** la obra se entiende con abrir la app.

- Etapa con pestañas, estado y notas.
- Visor deslizable con ampliación; edición, destacadas y privadas.
- Compras de materiales por etapa, con foto del recibo y totales.
- Pares y comparador.
- Papelera con restauración.
- Progreso y portada en Home; estados vacíos.

**Estado (22 dic 2026):** construido en local. Se movieron a después: reordenar etapas, selección múltiple y editar el título de una comparación. Descargar el original va con el ZIP, en el Sprint 3.

**Puerta de salida**
- [ ] Comparador usable con dedo, teclado y lector de pantalla. *(Teclado y arrastre probados; falta en teléfono y con lector de pantalla.)*
- [x] Borrar y restaurar foto, etapa y proyecto recupera todo, incluidos los pares.
- [ ] Auditoría automática de accesibilidad sin fallas y objetivos táctiles de 44 px o más.
- [ ] Etapa con 300 fotos: el desplazamiento se mantiene fluido en un Android de gama media.

## Sprint 3 · Compartir y confiar

**Resultado:** mandas un enlace a tu familia y puedes borrar fotos del teléfono con respaldo comprobado.

- Compartir: activar, caducar, revocar y regenerar; vista pública y proxy de imágenes.
- Descarga de la obra o de una etapa en ZIP.
- PWA instalable, aviso de versión nueva y pantalla sin conexión.
- Purga nocturna, cuotas, límites de uso, bitácora y alertas.
- Segunda copia de los originales y restauración ensayada.
- Aviso de privacidad y eliminación de cuenta.

**Estado (23 dic 2026):** construido en local. Faltan las alertas, que dependen del hosting, y los datos de la persona responsable en el aviso de privacidad.

**Puerta de salida**
- [x] Tras revocar, la página responde `404` de inmediato, y las imágenes también, salvo caché local de hasta 5 minutos.
- [x] La respuesta pública no contiene ids, ubicación, notas ni fotos privadas.
- [ ] El ZIP de una obra real abre en Windows y iPhone, y su número de fotos coincide con la app. *(En Windows sí, con datos de prueba y con más de 4 GB; falta iPhone y una obra real.)*
- [x] Una segunda cuenta recibe `404` al pedir el ZIP de otra.
- [ ] ZAP en staging sin hallazgos altos o medios sin resolver.
- [x] Restauración de la base y de un original, hecha y documentada.
- [ ] Lista de `04-seguridad.md` verificada contra la implementación.
- [ ] Una obra real completa usada de principio a fin.

## Sencillez · Que la use alguien de 60 años

- Primera vez guiada en tres preguntas; `Agregar foto` desde el inicio y la obra; subida con detalles plegados.
- Vocabulario único: "obra" en vez de "proyecto", "Durante" en vez de "Proceso", "Guardada" en vez de "Respaldada".
- Ayuda ilustrada en todas las pantallas.

**Estado (26 dic 2026):** construido y probado en local.

**Puerta de salida**
- [ ] Una persona de unos 60 años guarda una foto sin ayuda y sabe dónde quedó.

## Si hay que recortar

Se puede mover a después, en este orden: reordenar etapas, selección múltiple, caducidad del enlace, título de pares.

**No se recorta:** RLS y sus pruebas, verificación antes del ✓, papelera, segunda copia de originales ni aislamiento de la ruta pública.

## Criterios de corte para la v2 comercial

Se empieza la v2 cuando se cumplan **todos** los técnicos y al menos **dos** de demanda. Las cifras son una propuesta inicial para ajustar.

**Técnicos**
- 60 días de uso real sin perder ninguna foto.
- 99 % de las subidas quedan respaldadas sin ayuda, contando reintentos.
- Cero hallazgos críticos o altos abiertos.
- Costo mensual por cuenta conocido (almacenamiento, transformaciones y ancho de banda).

**Demanda**
- 5 personas ajenas a tu familia lo usan 4 semanas seguidas.
- 3 profesionales llevan 2 o más obras a la vez.
- 3 personas aceptan pagar un precio concreto, no solo dicen que lo harían.
- El reporte PDF se pide sin que lo menciones.

## Orden de la v2

1. **Reporte PDF** con `is_featured` y rango de fechas. Es lo más cercano a cobrar y usa datos que ya existen. Antes hay que revisar qué pide Infonavit en el trámite concreto; este plan no lo da por sabido.
2. **Cola offline** en IndexedDB. Exige decidir cuánto tiempo viven las fotos en el teléfono y cómo se borran al cerrar sesión.
3. **Equipos:** tablas `organizations` y `memberships` con roles. En la base cambian `app.my_project_ids()`, la política de `projects` y se agregan reglas por rol; las tablas de etapas y fotos quedan igual.
4. **Cámara con superposición** del "Antes". Requiere probar `getUserMedia` en iOS instalado como PWA antes de comprometerla.
5. **Cobro** con un proveedor externo, sin que datos de tarjeta toquen Cotar.

Antes de abrir el registro a empresas: passkeys, prueba de penetración externa y contrato de tratamiento de datos.
