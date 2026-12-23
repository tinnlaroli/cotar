# Seguridad

**Objetivo de referencia:** OWASP ASVS nivel 2, con prácticas de NIST SSDF (SP 800-218). Este documento define los controles; **el cumplimiento se demuestra cuando el código exista y pasen sus verificaciones**. Lo que falta verificar está en las puertas de salida de `05-plan.md`; las alertas y la prueba con ZAP requieren publicar.

## Qué protegemos

| Activo | Por qué importa |
|---|---|
| Fotos originales | Muestran el interior de una casa y pueden traer coordenadas GPS |
| Ubicación y notas | Domicilio, costos, problemas con contratistas |
| Disponibilidad de las fotos | La persona borra su copia del teléfono confiando en Cotar |
| Sesiones, tokens y secretos | Dan acceso a todo lo anterior |

## Modelo de amenazas (STRIDE)

| Amenaza | Escenario | Control |
|---|---|---|
| Suplantación | Adivinar el código de acceso | 5 intentos por código, 10 min de vida, límite por correo e IP |
| Suplantación | Robar la sesión | Cookie `__Host-`, `HttpOnly`; en la base solo el hash |
| Manipulación | Subir un archivo distinto al declarado | Firma con `public_id` y formatos fijos; verificación al confirmar |
| Manipulación | Enviar `owner_id` u otro campo de más | Esquema estricto y `GRANT UPDATE` por columna |
| Repudio | "Yo no activé ese enlace" | `audit_log` que la app no puede alterar |
| Divulgación | Cambiar un id en la URL para ver otra obra | RLS en la base, además de la consulta de la API |
| Divulgación | Quitar la transformación y obtener el original con GPS | Entrega `authenticated` con transformación firmada |
| Divulgación | Seguir viendo fotos tras revocar el enlace | Imágenes públicas por proxy que revisa el token |
| Denegación | Llenar el almacenamiento o gastar la cuota | Cuota por cuenta, límite de firmas y de tamaño |
| Pérdida de datos | Error en la purga | La base impide purgar antes de 30 días |
| Elevación | Falla en la ruta pública | El rol `cotar_public` no puede leer ninguna tabla |

## OWASP Top 10:2025

| Riesgo | Control en Cotar | Cómo se verifica |
|---|---|---|
| **A01** Control de acceso | RLS por dueño; `404` para recursos ajenos; rol público aislado; proxy con host fijo (SSRF) | `security_test.sql` ✅ y prueba por endpoint con dos cuentas |
| **A02** Configuración insegura | CSP y cabeceras; `config.ts` detiene el arranque si falta un secreto; sin detalles de error en producción | Prueba de cabeceras y OWASP ZAP en staging |
| **A03** Cadena de suministro | `npm ci` con lockfile, Dependabot, SBOM, acciones de GitHub fijadas por SHA | CI |
| **A04** Criptografía | TLS y HSTS; tokens de 256 bits de CSPRNG guardados como SHA-256; códigos con HMAC y pimienta | Pruebas unitarias |
| **A05** Inyección | SQL parametrizado; React escapa el texto; `dangerouslySetInnerHTML` prohibido por lint | Semgrep/CodeQL y lint |
| **A06** Diseño inseguro | Este modelo de amenazas; privado por defecto; cuotas | Revisión al iniciar cada sprint |
| **A07** Autenticación | Sin contraseñas; sesión rotada al entrar; cierre en todos los dispositivos | Pruebas de integración |
| **A08** Integridad | Verificación servidor a servidor con Cloudinary; migraciones revisadas; rama protegida | Pruebas y CI |
| **A09** Registro y alertas | Registro estructurado y `audit_log`; alertas (abajo) | Simulacro antes de abrir a terceros |
| **A10** Condiciones excepcionales | Un solo manejador de errores que **niega ante la duda**; límites de tiempo; confirmación idempotente | Pruebas con Cloudinary caído y respuestas parciales |

**OWASP API Security Top 10:2023:** autorización por objeto (API1) y por propiedad (API3) se cubren con RLS y permisos por columna; consumo de recursos (API4), con cuotas y paginación máxima; consumo inseguro de terceros (API10), validando con Zod las respuestas de Cloudinary.

## Controles concretos

### Sesión y acceso
- Código de 6 dígitos con `crypto.randomInt`, comparado con `timingSafeEqual`. Pedir uno nuevo invalida el anterior.
- El intento se descuenta con un `UPDATE` atómico, para que peticiones en paralelo no superen 5.
- Sesión: 30 días de inactividad y 90 días como máximo absoluto.
- CSRF: `SameSite=Lax`, verificación de `Origin` y JSON obligatorio.

- Crear cuenta: en producción la API no arranca sin `ALLOWED_EMAILS`, salvo que se ponga `OPEN_SIGNUP=true` a propósito. Evita que extraños gasten la cuota gratuita.

### Límites iniciales

| Ruta | Límite |
|---|---|
| `POST /auth/code` | 3 cada 15 min por correo; 10 por hora por IP |
| `POST /auth/verify` | 10 cada 15 min por IP |
| `POST /stages/:id/uploads` | 300 fotos por hora por cuenta |
| `GET …/export` | 1 a la vez y 10 por día por cuenta (una obra grande se baja por etapas) |
| `/public/share/*` | 120 por minuto por IP; imágenes, 600 |
| Resto | 300 por minuto por sesión |

### Cabeceras

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self';
  font-src 'self'; img-src 'self' blob: https://res.cloudinary.com;
  connect-src 'self' https://api.cloudinary.com; manifest-src 'self'; worker-src 'self';
  base-uri 'none'; form-action 'self'; frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(self), geolocation=(), microphone=()
```

### PWA
- El service worker guarda **solo** la interfaz. `/api/*` es `NetworkOnly`: datos y fotos no quedan en un teléfono compartido.
- Al cerrar sesión se limpian la caché de consultas y los datos locales.
- La actualización se ofrece con "Hay una versión nueva" y no interrumpe una subida.

### Fotos y privacidad
- El GPS no se lee, no se guarda en la base y no sale en las vistas transformadas. **Sí permanece dentro del original**, que solo descarga el dueño.
- Tipo permitido por lista cerrada; SVG excluido porque puede ejecutar código.
- México: hace falta aviso de privacidad, atención de derechos ARCO y revisar las transferencias a proveedores conforme a la LFPDPPP. Debe validarlo una persona abogada antes de abrir a terceros.

### Secretos
- Fuera de git; en el repositorio solo `.env.example` sin valores.
- Credenciales distintas por entorno, también en Cloudinary. Rotación semestral o ante sospecha.

### Registro y alertas
- Se registra: accesos, fallos de código, cambios de enlace, borrados, restauraciones, descarga de originales y de obras en ZIP, y purgas.
- Nunca se registra: códigos, cookies, tokens de enlace, URLs firmadas, correos completos o notas.
- Alertas: pico de códigos fallidos, errores `5xx`, purga fallida o con volumen inusual, cuota de Cloudinary al 80 %.

### Copias de seguridad
- Postgres con recuperación a un punto en el tiempo y **una restauración ensayada** antes de sugerir a nadie que borre fotos.
- La segunda copia vive fuera de Cloudinary (`npm run copia`) y su restauración se ensayó el 23 dic 2026: base vacía y un original borrado de Cloudinary, recuperado idéntico.
- El backup de Cloudinary está activo y **conserva las fotos borradas**. La purga no borra esas versiones; el aviso de privacidad lo dice.
- Una copia de seguridad conserva fotos ya purgadas: su retención se declara en el aviso de privacidad.

## Seguridad en el ciclo de desarrollo (SSDLC)

| Fase | Práctica | Evidencia |
|---|---|---|
| Requisitos | Cada historia incluye sus casos de abuso | Criterios de aceptación |
| Diseño | Actualizar el modelo de amenazas si cambia un límite de confianza | Este documento |
| Código | TypeScript estricto, lint de seguridad, revisión de cada PR | PR aprobado |
| Construcción | Escaneo de secretos, dependencias y SAST; SBOM | CI en verde |
| Pruebas | Migraciones y `security_test.sql` en Postgres real; pruebas de acceso entre cuentas | CI en verde |
| Despliegue | Staging con ZAP; migraciones con rol propio; reversa ensayada | Lista de salida |
| Operación | Alertas, parches y respuesta a incidentes | Registro de incidentes |

**Bloquean el merge:** pruebas fallidas, secreto detectado, vulnerabilidad alta o crítica explotable sin excepción escrita, tabla nueva sin RLS, endpoint nuevo sin prueba de acceso con otra cuenta.

**Plazos para corregir:** crítica, 48 horas; alta, 7 días; media, 30 días.

**Ante un incidente:** contener (revocar sesiones, rotar secretos, apagar enlaces) → conservar registros → medir alcance → avisar a personas afectadas → corregir y agregar una prueba que lo habría detectado.

## Riesgos aceptados en el MVP

| Riesgo | Por qué se acepta | Se revisa |
|---|---|---|
| `share_token` en claro en la base | Permite volver a copiar el enlace; es aleatorio, revocable y de solo lectura | v2 |
| URLs firmadas del dueño sin caducidad | Exige una función de Cloudinary sujeta al plan | v2 |
| Sin segundo factor | El acceso depende del correo de la persona | Antes de vender a equipos (passkeys) |
| La fecha EXIF se puede falsificar | Se muestra su origen, no se certifica | Si se ofrece valor probatorio |
