-- Pruebas de aislamiento y ciclo de vida. Todo se revierte al final.
-- Ejecutar con un rol administrador:  psql -v ON_ERROR_STOP=1 -f security_test.sql
BEGIN;

-- Verifica que una sentencia falle con el SQLSTATE esperado (varios separados por |).
-- PostgreSQL 18+ reporta RESTRICT como 23001; antes era 23503.
CREATE FUNCTION pg_temp.must_fail(stmt text, expected text, label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = ANY (string_to_array(expected, '|')) THEN RETURN; END IF;
    RAISE EXCEPTION 'FALLA %: se esperaba % y llegó % (%)', label, expected, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'FALLA %: la sentencia debió rechazarse', label;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.must_fail(text, text, text) TO PUBLIC;

-- Datos: Ana (a...) y Beto (b...), un proyecto cada quien.
INSERT INTO users (id, name, email) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Ana',  'ana@example.test'),
  ('b0000000-0000-4000-8000-000000000001', 'Beto', 'beto@example.test');
INSERT INTO projects (id, owner_id, name, location, share_token, is_share_enabled) VALUES
  ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Casa Ana', 'DIRECCION-SECRETA',
   'a0000000-0000-4000-8000-00000000000f', true),
  ('b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'Casa Beto', NULL,
   'b0000000-0000-4000-8000-00000000000f', false);
INSERT INTO stages (id, project_id, name, status, notes, sort_order) VALUES
  ('a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Techo', 'DONE', 'NOTA-SECRETA', 0),
  ('a0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'Pintura', 'TODO', NULL, 1),
  ('b0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'Entrada', 'TODO', NULL, 0);
INSERT INTO photos (id, stage_id, public_ref, cloudinary_public_id, url, type, caption, taken_at, taken_at_source,
                    is_private, is_original, bytes, width, height, content_hash, deleted_at)
SELECT v.id::uuid, v.stage::uuid, v.ref::uuid, v.pid, 'https://res.cloudinary.com/demo/' || v.pid, v.t::photo_type,
       v.pid, now(), 'EXIF', v.priv, true, 1000, 100, 100, sha256('mismo-archivo'::bytea), v.del
FROM (VALUES
  ('a0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000011','antes','BEFORE',false,NULL::timestamptz),
  ('a0000000-0000-4000-8000-000000000012','a0000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000012','despues','AFTER',false,NULL),
  ('a0000000-0000-4000-8000-000000000013','a0000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000013','foto-privada','AFTER',true,NULL),
  ('a0000000-0000-4000-8000-000000000014','a0000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000014','papelera-reciente','PROGRESS',false,now() - interval '29 days'),
  ('a0000000-0000-4000-8000-000000000015','a0000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000015','papelera-vieja','PROGRESS',false,now() - interval '31 days'),
  ('a0000000-0000-4000-8000-000000000016','a0000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000016','otra-etapa','AFTER',false,NULL),
  ('b0000000-0000-4000-8000-000000000011','b0000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000011','de-beto','BEFORE',false,NULL)
) AS v(id, stage, ref, pid, t, priv, del);
INSERT INTO photo_pairs (stage_id, title, before_photo_id, after_photo_id) VALUES
  ('a0000000-0000-4000-8000-000000000003','par-visible','a0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000012'),
  ('a0000000-0000-4000-8000-000000000003','par-con-privada','a0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000013');
INSERT INTO purchases (id, stage_id, name, store, total_cents, purchased_on, deleted_at) VALUES
  ('a0000000-0000-4000-8000-000000000021','a0000000-0000-4000-8000-000000000003','COMPRA-SECRETA','TIENDA-SECRETA',125050,'2026-12-01',NULL),
  ('a0000000-0000-4000-8000-000000000022','a0000000-0000-4000-8000-000000000003','compra-vieja',NULL,NULL,'2026-10-01',now() - interval '31 days'),
  ('b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000003','de-beto',NULL,100,'2026-12-01',NULL);

-- 1. Integridad
SELECT pg_temp.must_fail($q$INSERT INTO photo_pairs (stage_id, before_photo_id, after_photo_id) VALUES
  ('a0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000016')$q$,
  '23503', 'par con foto de otra etapa');
SELECT pg_temp.must_fail($q$DELETE FROM projects WHERE id = 'a0000000-0000-4000-8000-000000000002'$q$,
  '23503|23001', 'borrado físico de proyecto con etapas');

-- 2. cotar_app sin identidad: no ve nada
SET LOCAL ROLE cotar_app;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM projects) = 0, 'sin identidad se ven proyectos';
  ASSERT (SELECT count(*) FROM photos) = 0,   'sin identidad se ven fotos';
  ASSERT (SELECT count(*) FROM purchases) = 0, 'sin identidad se ven compras';
END $$;

-- 3. Como Ana: ve lo suyo, no lo de Beto
SELECT set_config('app.user_id', 'a0000000-0000-4000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  ASSERT (SELECT count(*) FROM projects) = 1, 'Ana debe ver 1 proyecto';
  ASSERT (SELECT count(*) FROM stages) = 2,   'Ana debe ver 2 etapas';
  ASSERT (SELECT count(*) FROM photos WHERE cloudinary_public_id = 'de-beto') = 0, 'Ana ve foto de Beto';
  ASSERT (SELECT count(*) FROM users) = 1,    'Ana ve otros usuarios';
  ASSERT (SELECT count(*) FROM purchases) = 2, 'Ana debe ver solo sus 2 compras';
  ASSERT (SELECT progress_pct = 50 AND photos_total = 4 AND stages_total = 2 FROM project_summaries), 'resumen incorrecto';
  -- Todas las fotos de prueba comparten hash: buscar repetidas no debe revelar la de Beto.
  ASSERT (SELECT count(*) FROM photos WHERE content_hash = sha256('mismo-archivo'::bytea)) = 6,
    'la búsqueda de repetidas debe ver solo las 6 fotos de Ana';
  UPDATE stages SET name = 'hackeada' WHERE id = 'b0000000-0000-4000-8000-000000000003';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'Ana modificó una etapa de Beto';
END $$;
INSERT INTO projects (owner_id, name) VALUES ('a0000000-0000-4000-8000-000000000001', 'Proyecto propio') RETURNING id;
SELECT pg_temp.must_fail($q$INSERT INTO projects (owner_id, name) VALUES ('b0000000-0000-4000-8000-000000000001','x')$q$,
  '42501', 'crear proyecto a nombre de otro');
SELECT pg_temp.must_fail($q$INSERT INTO stages (project_id, name) VALUES ('b0000000-0000-4000-8000-000000000002','x')$q$,
  '42501', 'crear etapa en proyecto ajeno');
SELECT pg_temp.must_fail($q$UPDATE photos SET stage_id = 'b0000000-0000-4000-8000-000000000003'
  WHERE id = 'a0000000-0000-4000-8000-000000000016'$q$, '42501', 'mover foto a etapa ajena');
SELECT pg_temp.must_fail($q$UPDATE projects SET owner_id = 'b0000000-0000-4000-8000-000000000001'$q$,
  '42501', 'cambiar owner_id');
SELECT pg_temp.must_fail('UPDATE photos SET content_hash = sha256(''x''::bytea)', '42501', 'alterar el hash de una foto');
SELECT pg_temp.must_fail('DELETE FROM photos', '42501', 'borrado físico desde la app');
SELECT pg_temp.must_fail('DELETE FROM purchases', '42501', 'borrado físico de compras desde la app');
SELECT pg_temp.must_fail($q$INSERT INTO purchases (stage_id, name, purchased_on) VALUES
  ('b0000000-0000-4000-8000-000000000003','x','2026-12-01')$q$, '42501', 'comprar en etapa ajena');
SELECT pg_temp.must_fail($q$UPDATE purchases SET stage_id = 'b0000000-0000-4000-8000-000000000003'$q$,
  '42501', 'mover compra a etapa ajena');
SELECT pg_temp.must_fail('SELECT * FROM sessions', '42501', 'leer sesiones desde la app');
INSERT INTO audit_log (user_id, action) VALUES ('a0000000-0000-4000-8000-000000000001', 'share.enabled');
SELECT pg_temp.must_fail('DELETE FROM audit_log', '42501', 'borrar bitácora');
SELECT pg_temp.must_fail('UPDATE audit_log SET action = ''x.y''', '42501', 'alterar bitácora');

-- 4. Enlace público
SET LOCAL ROLE cotar_public;
SELECT pg_temp.must_fail('SELECT * FROM public.photos', '42501', 'rol público lee tablas');
SELECT pg_temp.must_fail('SELECT * FROM public.purchases', '42501', 'rol público lee compras');
SELECT pg_temp.must_fail($q$SELECT share.active_project_id('a0000000-0000-4000-8000-00000000000f')$q$,
  '42501', 'rol público obtiene id interno');
DO $$
DECLARE t constant uuid := 'a0000000-0000-4000-8000-00000000000f'; j jsonb := share.get_project(t);
BEGIN
  ASSERT j->>'name' = 'Casa Ana', 'el enlace activo no responde';
  ASSERT jsonb_array_length(j->'stages'->0->'photos') = 2, 'deben verse 2 fotos públicas';
  ASSERT jsonb_array_length(j->'stages'->0->'pairs') = 1,  'debe verse solo el par sin privadas';
  ASSERT j::text !~ 'privada|papelera|SECRETA|cloudinary|a0000000-', 'fuga de datos: ' || j::text;
  ASSERT share.get_photo_asset(t, 'a1000000-0000-4000-8000-000000000011') = 'antes', 'foto pública no resuelve';
  ASSERT share.get_photo_asset(t, 'a1000000-0000-4000-8000-000000000013') IS NULL, 'foto privada accesible';
  ASSERT share.get_photo_asset(t, 'a1000000-0000-4000-8000-000000000014') IS NULL, 'foto en papelera accesible';
  ASSERT share.get_photo_asset(t, 'b1000000-0000-4000-8000-000000000011') IS NULL, 'foto de otro proyecto accesible';
  ASSERT share.get_project('b0000000-0000-4000-8000-00000000000f') IS NULL, 'enlace desactivado responde';
END $$;

-- 5. Regenerar y caducar: el enlace viejo muere al instante
SET LOCAL ROLE cotar_app;
UPDATE projects SET share_token = DEFAULT WHERE id = 'a0000000-0000-4000-8000-000000000002';
SET LOCAL ROLE cotar_public;
DO $$ BEGIN
  ASSERT share.get_project('a0000000-0000-4000-8000-00000000000f') IS NULL, 'token regenerado sigue activo';
  ASSERT share.get_photo_asset('a0000000-0000-4000-8000-00000000000f', 'a1000000-0000-4000-8000-000000000011') IS NULL,
    'imagen accesible con token regenerado';
END $$;
RESET ROLE;
UPDATE projects SET share_token = 'a0000000-0000-4000-8000-0000000000ff', share_expires_at = now() - interval '1 minute'
  WHERE id = 'a0000000-0000-4000-8000-000000000002';
SET LOCAL ROLE cotar_public;
DO $$ BEGIN
  ASSERT share.get_project('a0000000-0000-4000-8000-0000000000ff') IS NULL, 'enlace caducado responde';
END $$;

-- 6. Purga: solo lo que superó 30 días, incluso con un DELETE sin filtro
SET LOCAL ROLE cotar_system;
DO $$ DECLARE n int; BEGIN
  DELETE FROM photos;
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, format('la purga borró %s fotos, debía borrar 1', n);
  ASSERT NOT EXISTS (SELECT 1 FROM photos WHERE cloudinary_public_id = 'papelera-vieja'), 'purgó la foto equivocada';
  DELETE FROM purchases;
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, format('la purga borró %s compras, debía borrar 1', n);
END $$;

-- 7. Proyecto borrado hace 31 días: se purga de abajo hacia arriba
RESET ROLE;
UPDATE projects SET deleted_at = now() - interval '31 days' WHERE id = 'a0000000-0000-4000-8000-000000000002';
SET LOCAL ROLE cotar_system;
DO $$ BEGIN
  DELETE FROM photos; DELETE FROM purchases; DELETE FROM stages; DELETE FROM projects;
  ASSERT (SELECT count(*) FROM photos) = 1 AND (SELECT count(*) FROM stages) = 1, 'la purga tocó datos de Beto';
  ASSERT NOT EXISTS (SELECT 1 FROM projects WHERE name = 'Casa Ana'), 'proyecto vencido no se purgó';
END $$;

RESET ROLE;
ROLLBACK;
\echo 'OK: todas las pruebas de seguridad pasaron'
