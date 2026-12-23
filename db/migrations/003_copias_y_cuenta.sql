-- Segunda copia de los originales y eliminación de cuenta. Requiere 002_compras.sql.

BEGIN;

-- Lo escribe solo `npm run copia`, después de comprobar el archivo guardado fuera de Cloudinary.
ALTER TABLE photos ADD COLUMN copied_at timestamptz;

-- La cuenta se elimina 30 días después de pedirlo; entrar antes lo cancela.
ALTER TABLE users ADD COLUMN delete_requested_at timestamptz;
GRANT UPDATE (delete_requested_at) ON users TO cotar_system;

COMMIT;
