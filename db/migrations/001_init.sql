-- Cotar · esquema inicial. Requiere PostgreSQL 15+ y 000_roles.sql.
-- Ejecutar con el rol dueño de las migraciones, nunca con cotar_app.
--
-- Las columnas marcadas [+] no estaban en el modelo original; el motivo va al lado.

BEGIN;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app;    -- identidad y reglas de acceso
CREATE SCHEMA share;  -- única superficie visible para el enlace público

-- Ninguna función nueva es ejecutable por todos de forma implícita.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TYPE stage_status    AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');
CREATE TYPE photo_type      AS ENUM ('BEFORE', 'PROGRESS', 'AFTER');
CREATE TYPE taken_at_source AS ENUM ('EXIF', 'FILE', 'UPLOAD', 'MANUAL');

-- ───────────────────────── Tablas del producto ─────────────────────────

CREATE TABLE users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email       text NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email)
);

CREATE TABLE projects (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name              text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description       text CHECK (char_length(description) <= 2000),
  location          text CHECK (char_length(location) <= 300),
  share_token       uuid NOT NULL DEFAULT gen_random_uuid(),
  is_share_enabled  boolean NOT NULL DEFAULT false,
  share_expires_at  timestamptz,  -- [+] enlaces con caducidad; NULL = sin caducidad
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,  -- [+] borrar un proyecto también debe ser reversible
  CONSTRAINT projects_share_token_key UNIQUE (share_token)
);
CREATE INDEX projects_owner_idx ON projects (owner_id, created_at DESC);

CREATE TABLE stages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RESTRICT: un CASCADE borraría filas de photos y dejaría archivos huérfanos en Cloudinary.
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  status      stage_status NOT NULL DEFAULT 'TODO',
  notes       text CHECK (char_length(notes) <= 10000),
  sort_order  integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz   -- [+] mismo motivo que en projects
);
CREATE INDEX stages_project_idx ON stages (project_id, sort_order, created_at);

CREATE TABLE photos (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id              uuid NOT NULL REFERENCES stages(id) ON DELETE RESTRICT,
  -- [+] identificador para el enlace público, así nunca se expone photos.id
  public_ref            uuid NOT NULL DEFAULT gen_random_uuid(),
  cloudinary_public_id  text NOT NULL CHECK (char_length(cloudinary_public_id) BETWEEN 1 AND 255),
  -- Referencia interna al original. La API nunca la devuelve: el original puede traer GPS.
  url                   text NOT NULL CHECK (url LIKE 'https://res.cloudinary.com/%'),
  type                  photo_type NOT NULL,
  caption               text CHECK (char_length(caption) <= 500),
  taken_at              timestamptz NOT NULL,
  taken_at_source       taken_at_source NOT NULL,  -- [+] distingue fecha de cámara de fecha escrita a mano
  uploaded_at           timestamptz NOT NULL DEFAULT now(),
  is_featured           boolean NOT NULL DEFAULT false,
  is_private            boolean NOT NULL DEFAULT false,
  is_original           boolean NOT NULL,          -- [+] false = se comprimió antes de subir
  bytes                 bigint  NOT NULL CHECK (bytes > 0),   -- [+] cuota por cuenta
  width                 integer NOT NULL CHECK (width > 0),   -- [+] reserva espacio, evita saltos
  height                integer NOT NULL CHECK (height > 0),  -- [+]
  -- [+] SHA-256 del archivo en el teléfono, antes de comprimir. Detecta repetidas.
  -- Sin UNIQUE a propósito: la persona puede decidir subirla otra vez.
  content_hash          bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  deleted_at            timestamptz,
  CONSTRAINT photos_cloudinary_key UNIQUE (cloudinary_public_id),
  CONSTRAINT photos_public_ref_key UNIQUE (public_ref),
  CONSTRAINT photos_id_stage_key   UNIQUE (id, stage_id)  -- destino de las FK de photo_pairs
);
CREATE INDEX photos_gallery_idx  ON photos (stage_id, type, taken_at DESC, id) WHERE deleted_at IS NULL;
CREATE INDEX photos_featured_idx ON photos (stage_id, taken_at) WHERE is_featured AND deleted_at IS NULL;
CREATE INDEX photos_hash_idx     ON photos (content_hash, stage_id);
CREATE INDEX photos_trash_idx    ON photos (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE photo_pairs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id         uuid NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
  title            text CHECK (char_length(title) <= 120),
  before_photo_id  uuid NOT NULL,
  after_photo_id   uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pairs_distinct CHECK (before_photo_id <> after_photo_id),
  CONSTRAINT pairs_unique   UNIQUE (before_photo_id, after_photo_id),
  -- FK compuestas: ambas fotos pertenecen a la misma etapa que el par.
  CONSTRAINT pairs_before_fk FOREIGN KEY (before_photo_id, stage_id)
    REFERENCES photos (id, stage_id) ON DELETE CASCADE,
  CONSTRAINT pairs_after_fk  FOREIGN KEY (after_photo_id, stage_id)
    REFERENCES photos (id, stage_id) ON DELETE CASCADE
);
CREATE INDEX pairs_stage_idx ON photo_pairs (stage_id, created_at);
CREATE INDEX pairs_after_idx ON photo_pairs (after_photo_id);

-- ───────────────────── Tablas de soporte y seguridad ─────────────────────

-- Código de un solo uso por correo. Se guarda HMAC-SHA256(código, pimienta), nunca el código.
CREATE TABLE login_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text NOT NULL CHECK (email = lower(email)),
  code_hash    bytea NOT NULL CHECK (octet_length(code_hash) = 32),
  attempts     smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_codes_email_idx ON login_codes (email, created_at DESC);

-- Sesión opaca. La cookie lleva el token; aquí solo su SHA-256.
CREATE TABLE sessions (
  token_hash    bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx    ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Cada firma de Cloudinary nace de un intento registrado. Sirve para fijar el
-- public_id desde el servidor, contar cuota y encontrar archivos huérfanos.
CREATE TABLE upload_intents (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage_id              uuid NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
  cloudinary_public_id  text NOT NULL UNIQUE,
  declared_mime         text NOT NULL
    CHECK (declared_mime IN ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif')),
  declared_bytes        bigint NOT NULL CHECK (declared_bytes > 0),
  content_hash          bytea NOT NULL CHECK (octet_length(content_hash) = 32),  -- se copia a photos al confirmar
  created_at            timestamptz NOT NULL DEFAULT now(),
  expires_at            timestamptz NOT NULL DEFAULT now() + interval '1 hour',
  confirmed_at          timestamptz
);
CREATE INDEX intents_pending_idx ON upload_intents (expires_at) WHERE confirmed_at IS NULL;
CREATE INDEX intents_user_idx    ON upload_intents (user_id, created_at DESC);
CREATE INDEX intents_stage_idx   ON upload_intents (stage_id);

-- Bitácora de seguridad. La aplicación puede agregar, no modificar ni borrar.
CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL CHECK (action ~ '^[a-z_]+\.[a-z_]+$'),  -- p. ej. share.rotated
  entity_id   uuid,
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,  -- sin tokens, códigos ni URLs firmadas
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_user_idx ON audit_log (user_id, created_at DESC);

-- ───────────────────────── Identidad y acceso ─────────────────────────
-- La API abre una transacción por petición y ejecuta:
--   SELECT set_config('app.user_id', $1, true);
-- El tercer argumento (true) limita el valor a la transacción; con pool de conexiones
-- es indispensable para que la identidad no pase a la siguiente petición.

CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

-- Punto central de autorización para etapas, fotos y pares. Para equipos en v2 se
-- cambian esta función y la política de projects; las demás políticas no se tocan.
CREATE FUNCTION app.my_project_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT id FROM public.projects WHERE owner_id = app.current_user_id() $$;

CREATE FUNCTION app.my_stage_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT id FROM public.stages WHERE project_id IN (SELECT app.my_project_ids()) $$;

-- Ventana de recuperación: 30 días desde que se borró la foto, su etapa o su proyecto.
-- LEAST ignora los NULL.
CREATE FUNCTION app.purgeable_photo_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT ph.id
  FROM public.photos ph
  JOIN public.stages s   ON s.id = ph.stage_id
  JOIN public.projects p ON p.id = s.project_id
  WHERE least(ph.deleted_at, s.deleted_at, p.deleted_at) < now() - interval '30 days'
$$;

CREATE FUNCTION app.purgeable_stage_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.id
  FROM public.stages s
  JOIN public.projects p ON p.id = s.project_id
  WHERE least(s.deleted_at, p.deleted_at) < now() - interval '30 days'
$$;

ALTER TABLE users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects       ENABLE ROW LEVEL SECURITY;
ALTER TABLE stages         ENABLE ROW LEVEL SECURITY;
ALTER TABLE photos         ENABLE ROW LEVEL SECURITY;
ALTER TABLE photo_pairs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_codes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log      ENABLE ROW LEVEL SECURITY;

-- cotar_app: solo lo propio. Sin app.user_id no se ve nada.
CREATE POLICY app_users ON users TO cotar_app
  USING (id = app.current_user_id()) WITH CHECK (id = app.current_user_id());
-- Compara owner_id directo: con la función, INSERT ... RETURNING fallaría porque
-- la fila nueva aún no es visible para ella.
CREATE POLICY app_projects ON projects TO cotar_app
  USING (owner_id = app.current_user_id()) WITH CHECK (owner_id = app.current_user_id());
CREATE POLICY app_stages ON stages TO cotar_app
  USING (project_id IN (SELECT app.my_project_ids()))
  WITH CHECK (project_id IN (SELECT app.my_project_ids()));
CREATE POLICY app_photos ON photos TO cotar_app
  USING (stage_id IN (SELECT app.my_stage_ids()))
  WITH CHECK (stage_id IN (SELECT app.my_stage_ids()));
CREATE POLICY app_pairs ON photo_pairs TO cotar_app
  USING (stage_id IN (SELECT app.my_stage_ids()))
  WITH CHECK (stage_id IN (SELECT app.my_stage_ids()));
CREATE POLICY app_intents ON upload_intents TO cotar_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND stage_id IN (SELECT app.my_stage_ids()));
CREATE POLICY app_audit_read ON audit_log FOR SELECT TO cotar_app
  USING (user_id = app.current_user_id());
CREATE POLICY app_audit_add ON audit_log FOR INSERT TO cotar_app
  WITH CHECK (user_id = app.current_user_id());

-- cotar_system: login y purga. La base impide purgar antes de tiempo.
CREATE POLICY sys_users    ON users       TO cotar_system USING (true) WITH CHECK (true);
CREATE POLICY sys_codes    ON login_codes TO cotar_system USING (true) WITH CHECK (true);
CREATE POLICY sys_sessions ON sessions    TO cotar_system USING (true) WITH CHECK (true);
CREATE POLICY sys_audit    ON audit_log   FOR INSERT TO cotar_system WITH CHECK (true);
CREATE POLICY sys_photos_read    ON photos   FOR SELECT TO cotar_system USING (true);
CREATE POLICY sys_photos_purge   ON photos   FOR DELETE TO cotar_system
  USING (id IN (SELECT app.purgeable_photo_ids()));
CREATE POLICY sys_stages_read    ON stages   FOR SELECT TO cotar_system USING (true);
CREATE POLICY sys_stages_purge   ON stages   FOR DELETE TO cotar_system
  USING (id IN (SELECT app.purgeable_stage_ids()));
CREATE POLICY sys_projects_read  ON projects FOR SELECT TO cotar_system USING (true);
CREATE POLICY sys_projects_purge ON projects FOR DELETE TO cotar_system
  USING (deleted_at < now() - interval '30 days');
CREATE POLICY sys_intents_read   ON upload_intents FOR SELECT TO cotar_system USING (true);
CREATE POLICY sys_intents_purge  ON upload_intents FOR DELETE TO cotar_system
  USING (expires_at < now() - interval '1 day');

-- ───────────────────────── Vista para el Home ─────────────────────────
-- security_invoker: respeta el RLS de quien consulta, no el del dueño de la vista.

CREATE VIEW project_summaries WITH (security_invoker = true) AS
SELECT
  p.id, p.name, p.location, p.is_share_enabled, p.created_at,
  st.total  AS stages_total,
  st.done   AS stages_done,
  CASE WHEN st.total = 0 THEN 0 ELSE round(100.0 * st.done / st.total)::int END AS progress_pct,
  ph.total  AS photos_total,
  cover.id  AS cover_photo_id
FROM projects p
CROSS JOIN LATERAL (
  SELECT count(*)::int AS total, (count(*) FILTER (WHERE s.status = 'DONE'))::int AS done
  FROM stages s WHERE s.project_id = p.id AND s.deleted_at IS NULL
) st
CROSS JOIN LATERAL (
  SELECT count(*)::int AS total
  FROM photos f JOIN stages s ON s.id = f.stage_id
  WHERE s.project_id = p.id AND s.deleted_at IS NULL AND f.deleted_at IS NULL
) ph
LEFT JOIN LATERAL (
  SELECT f.id
  FROM photos f JOIN stages s ON s.id = f.stage_id
  WHERE s.project_id = p.id AND s.deleted_at IS NULL AND f.deleted_at IS NULL
  ORDER BY f.is_featured DESC, f.taken_at DESC, f.id
  LIMIT 1
) cover ON true
WHERE p.deleted_at IS NULL;

-- ───────────────────────── Enlace público ─────────────────────────

CREATE FUNCTION share.active_project_id(p_token uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT id FROM public.projects
  WHERE share_token = p_token
    AND is_share_enabled
    AND deleted_at IS NULL
    AND (share_expires_at IS NULL OR share_expires_at > now())
$$;

-- Lista blanca de campos. Quedan fuera a propósito: ids internos, dueño, ubicación,
-- notas de etapa, url, public_id de Cloudinary y toda foto privada o en papelera.
-- Devuelve NULL si el enlace no existe, fue revocado o caducó (la API responde igual).
CREATE FUNCTION share.get_project(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'name', p.name,
    'description', p.description,
    'stages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', s.name,
        'status', s.status,
        'photos', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'ref', f.public_ref, 'type', f.type, 'caption', f.caption,
            'takenAt', f.taken_at, 'width', f.width, 'height', f.height
          ) ORDER BY f.taken_at, f.id)
          FROM public.photos f
          WHERE f.stage_id = s.id AND NOT f.is_private AND f.deleted_at IS NULL
        ), '[]'::jsonb),
        'pairs', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'title', pp.title, 'beforeRef', b.public_ref, 'afterRef', a.public_ref
          ) ORDER BY pp.created_at, pp.id)
          FROM public.photo_pairs pp
          JOIN public.photos b ON b.id = pp.before_photo_id AND NOT b.is_private AND b.deleted_at IS NULL
          JOIN public.photos a ON a.id = pp.after_photo_id  AND NOT a.is_private AND a.deleted_at IS NULL
          WHERE pp.stage_id = s.id
        ), '[]'::jsonb)
      ) ORDER BY s.sort_order, s.created_at, s.id)
      FROM public.stages s
      WHERE s.project_id = p.id AND s.deleted_at IS NULL
    ), '[]'::jsonb)
  )
  FROM public.projects p
  WHERE p.id = share.active_project_id(p_token)
$$;

-- Para el proxy de imágenes. El resultado se queda en el servidor.
CREATE FUNCTION share.get_photo_asset(p_token uuid, p_ref uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT f.cloudinary_public_id
  FROM public.photos f
  JOIN public.stages s ON s.id = f.stage_id AND s.deleted_at IS NULL
  WHERE f.public_ref = p_ref
    AND s.project_id = share.active_project_id(p_token)
    AND NOT f.is_private
    AND f.deleted_at IS NULL
$$;

-- ───────────────────────── Permisos ─────────────────────────
-- UPDATE por columna: aunque la API aceptara campos de más (mass assignment),
-- la base rechaza cambiar owner_id, uploaded_at, bytes, etc.

GRANT USAGE ON SCHEMA public, app TO cotar_app, cotar_system;
GRANT USAGE ON SCHEMA share TO cotar_public;

GRANT EXECUTE ON FUNCTION app.current_user_id(), app.my_project_ids(), app.my_stage_ids() TO cotar_app;
GRANT EXECUTE ON FUNCTION app.purgeable_photo_ids(), app.purgeable_stage_ids() TO cotar_system;
GRANT EXECUTE ON FUNCTION share.get_project(uuid), share.get_photo_asset(uuid, uuid) TO cotar_public;

GRANT SELECT, UPDATE (name) ON users TO cotar_app;
GRANT SELECT, INSERT,
  UPDATE (name, description, location, share_token, is_share_enabled, share_expires_at, deleted_at)
  ON projects TO cotar_app;
GRANT SELECT, INSERT, UPDATE (name, status, notes, sort_order, deleted_at) ON stages TO cotar_app;
GRANT SELECT, INSERT,
  UPDATE (stage_id, type, caption, taken_at, taken_at_source, is_featured, is_private, deleted_at)
  ON photos TO cotar_app;
GRANT SELECT, INSERT, UPDATE (title), DELETE ON photo_pairs TO cotar_app;
GRANT SELECT, INSERT, UPDATE (confirmed_at) ON upload_intents TO cotar_app;
GRANT SELECT, INSERT ON audit_log TO cotar_app;
GRANT SELECT ON project_summaries TO cotar_app;

GRANT SELECT, INSERT, DELETE ON users TO cotar_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON login_codes, sessions TO cotar_system;
GRANT INSERT ON audit_log TO cotar_system;
GRANT SELECT, DELETE ON photos, stages, projects, upload_intents TO cotar_system;

COMMIT;
