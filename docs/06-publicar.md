# Publicar Cotar gratis

Orden: **Neon → Resend → Render → revisar**. Las cuentas las abre la persona dueña, con verificación en dos pasos. Ninguno de estos planes necesita pago; si alguno pide tarjeta, detente ahí.

**No pegues claves ni conexiones en chats ni capturas.**

## 1. Neon: la base de datos

1. Entra a [neon.com](https://neon.com) y crea una cuenta gratuita.
2. Crea un proyecto llamado `cotar`, en la región **AWS US East 2 (Ohio)**. Deja la versión de Postgres que propone.
3. Pulsa **Connect** y copia la *Connection string*. Empieza con `postgresql://`.
4. En la carpeta de Cotar, ejecuta:

   ```powershell
   npm run produccion
   ```

   La primera vez crea el archivo `.env.produccion`. Ábrelo, pega la conexión después de `DATABASE_URL_ADMIN=` y guarda.
5. Ejecuta el mismo comando otra vez. Debe terminar con "Los tres accesos funcionan y están aislados".

La región debe ser la misma en Neon y en Render. Si Ohio no aparece, elige otra que ofrezcan ambos y cambia `region` en `render.yaml` **antes** del paso 3.

## 2. Resend: el correo con el código

1. Entra a [resend.com](https://resend.com) y crea la cuenta **con el mismo correo que usarás para entrar a Cotar**. Sin dominio propio, Resend solo entrega a ese correo.
2. En **API Keys**, crea una con permiso **Sending access** y guárdala para el paso 3. Solo se muestra una vez.

Tu familia no necesita cuenta: ve la obra con el enlace para compartir. Para que otras personas entren con su correo hace falta un dominio propio verificado en Resend; después se cambia `MAIL_FROM` y se agregan sus correos a `ALLOWED_EMAILS`.

## 3. Render: la app

`render.yaml` debe estar ya en GitHub.

1. Entra a [render.com](https://render.com) con tu cuenta de GitHub. Da acceso **solo** al repositorio `cotar`.
2. Elige **New → Blueprint** y selecciona `cotar`.
3. Llena lo que pide:

   | Variable | De dónde sale |
   |---|---|
   | `DATABASE_URL_APP`, `DATABASE_URL_PUBLIC`, `DATABASE_URL_SYSTEM` | `.env.produccion`, cada una en la suya. **Nunca** `DATABASE_URL_ADMIN` |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `.env` |
   | `RESEND_API_KEY` | Paso 2 |
   | `ALLOWED_EMAILS` | Tu correo, el mismo de Resend |

4. Comprueba que diga **Free** y pulsa el botón para crear. Tarda unos minutos.
5. Copia la dirección que asigna, parecida a `https://cotar-xxxx.onrender.com`.

## 4. Revisar

```powershell
npm run revisar -- https://TU-DIRECCION.onrender.com
```

En Render el valor medido es 3 y ya está en `render.yaml`. Si `revisar` dice que los límites aceptan direcciones inventadas, baja el valor en `render.yaml`. Si cambias de hosting, vuelve a medirlo: un valor corto junta a varias personas en el mismo límite, y eso no se nota desde fuera.

Luego, en el teléfono: abre la dirección, entra con tu correo, sube una foto, comparte la obra y abre el enlace en otro aparato.

## Después

- **Publicar cambios:** cada envío a `main` se publica solo, si pasan las pruebas de GitHub.
- **Si el cambio trae una migración nueva:** ejecuta `npm run produccion` **antes** de enviarlo.
- **Segunda copia de lo publicado:** `npm run copia:produccion`. Se guarda en `Cotar-copia-produccion`. No es automática.
- **La base publicada empieza vacía.** Tus obras locales se quedan en tu computadora; vuelve a subir las que quieras. No restaures la copia local ahí: ambas bases compartirían los mismos archivos y borrar en una afectaría a la otra.

## Límites del plan gratis

| Servicio | Límite | Qué notarás |
|---|---|---|
| Render | Se duerme tras 15 min sin uso | La primera visita tarda cerca de un minuto |
| Neon | 1 GB por proyecto | Alcanza de sobra: las fotos no van ahí |
| Cloudinary | 25 créditos al mes, 10 MB por foto | Se comparten entre tu computadora y lo publicado |

## Si algo falla

| Síntoma | Causa probable |
|---|---|
| El despliegue dice "Configuración incompleta" | Falta la variable que nombra el registro |
| No llega el código | Correo distinto al de Resend, no está en `ALLOWED_EMAILS`, o cayó en spam |
| "La petición no viene de Cotar" | Entraste por otra dirección; con dominio propio, define `APP_ORIGIN` |
| Se filtró una conexión de la base | Borra las tres líneas `DATABASE_URL_APP/PUBLIC/SYSTEM` de `.env.produccion`, ejecuta `npm run produccion` y pega las nuevas en Render |
