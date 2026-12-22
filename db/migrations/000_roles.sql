-- Cotar · roles de base de datos (mínimo privilegio)
-- Ejecutar una vez por clúster, con un rol administrador.
--
-- Se crean SIN login ni contraseña a propósito: este archivo vive en git.
-- En cada entorno, fuera del repositorio:
--   ALTER ROLE cotar_app LOGIN PASSWORD '<desde el gestor de secretos>';

DO $$
DECLARE r text;
BEGIN
  -- cotar_app:    rutas autenticadas. Sujeto a RLS; no puede borrar fotos.
  -- cotar_public: solo /api/public/*. No lee ninguna tabla; solo ejecuta funciones share.*
  -- cotar_system: login y tareas de purga. Nunca atiende rutas de proyectos.
  FOREACH r IN ARRAY ARRAY['cotar_app', 'cotar_public', 'cotar_system'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', r);
    END IF;
  END LOOP;
END $$;
