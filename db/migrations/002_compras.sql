-- Compras de materiales por etapa. Requiere 001_init.sql.
-- Son privadas: el enlace público (esquema share) no las lee ni las menciona.

BEGIN;

CREATE TABLE purchases (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RESTRICT por el mismo motivo que photos: puede haber un archivo en Cloudinary.
  stage_id         uuid NOT NULL REFERENCES stages(id) ON DELETE RESTRICT,
  name             text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  details          text CHECK (char_length(details) <= 500),   -- marca, color, modelo
  quantity         numeric(12,3) CHECK (quantity > 0),
  unit             text CHECK (char_length(unit) <= 20),
  -- Centavos en entero: con decimales flotantes los totales no cuadran. NULL = sin precio anotado.
  total_cents      bigint CHECK (total_cents BETWEEN 0 AND 99999999999),
  store            text CHECK (char_length(store) <= 120),
  purchased_on     date NOT NULL CHECK (purchased_on >= DATE '1990-01-01'),
  -- Foto del material o del recibo. No vive en photos para no mezclarse con la obra ni publicarse.
  image_public_id  text UNIQUE CHECK (char_length(image_public_id) BETWEEN 1 AND 255),
  image_bytes      bigint CHECK (image_bytes > 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  CONSTRAINT purchases_image_complete CHECK ((image_public_id IS NULL) = (image_bytes IS NULL))
);
CREATE INDEX purchases_stage_idx ON purchases (stage_id, purchased_on DESC, id) WHERE deleted_at IS NULL;
CREATE INDEX purchases_trash_idx ON purchases (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE FUNCTION app.purgeable_purchase_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.id
  FROM public.purchases c
  JOIN public.stages s   ON s.id = c.stage_id
  JOIN public.projects p ON p.id = s.project_id
  WHERE least(c.deleted_at, s.deleted_at, p.deleted_at) < now() - interval '30 days'
$$;

ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_purchases ON purchases TO cotar_app
  USING (stage_id IN (SELECT app.my_stage_ids()))
  WITH CHECK (stage_id IN (SELECT app.my_stage_ids()));
CREATE POLICY sys_purchases_read  ON purchases FOR SELECT TO cotar_system USING (true);
CREATE POLICY sys_purchases_purge ON purchases FOR DELETE TO cotar_system
  USING (id IN (SELECT app.purgeable_purchase_ids()));

-- PostgreSQL concede EXECUTE a todos en funciones nuevas; se quita de forma explícita.
REVOKE EXECUTE ON FUNCTION app.purgeable_purchase_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.purgeable_purchase_ids() TO cotar_system;
GRANT SELECT, INSERT,
  UPDATE (stage_id, name, details, quantity, unit, total_cents, store, purchased_on,
          image_public_id, image_bytes, deleted_at)
  ON purchases TO cotar_app;
GRANT SELECT, DELETE ON purchases TO cotar_system;

COMMIT;
