-- Decisión D2 de docs/asistente-plan.md: APROBADA por el dueño (Operador de novedades y Contador usan el asistente). NO está aplicada a ninguna base: correrla a mano.
-- Da el permiso asistente.usar a «Operador de novedades» y «Contador» (plantillas y copias de cada empresa).
-- «Consulta» queda afuera a propósito (se puede sumar al IN (…) si el dueño lo decide).
-- Requiere que asistente-alta-modulo-permiso.sql (o el seed) ya haya creado el permiso 79. Idempotente.
-- Antes de correrlo: SELECT DISTINCT nmrol FROM roles; y comprobar que los nombres coinciden.

BEGIN;

INSERT INTO rol_permisos (idrol, idpermiso, created_at, updated_at)
SELECT r.idrol, 79, now(), now()
FROM roles r
WHERE r.deleted_at IS NULL
  AND r.nmrol IN ('Operador de novedades', 'Contador')
  AND EXISTS (SELECT 1 FROM permisos p WHERE p.idpermiso = 79)
ON CONFLICT (idrol, idpermiso) DO NOTHING;

COMMIT;
