-- Alta del módulo ASISTENTE y del permiso asistente.usar (F0 del asistente de IA).
-- NO está aplicada a ninguna base. Es idempotente: se puede correr más de una vez.
-- Cómo aplicarla: ver docs/asistente.md §"Alta en la base". Alternativa equivalente: `npm run prisma:seed`
-- (el seed ya trae el módulo y el permiso), pero el seed no copia el permiso a los roles que las empresas
-- ya clonaron; este script sí.

BEGIN;

INSERT INTO modulos (idmodulo, codigo, nmmodulo, descripcion, created_at, updated_at)
VALUES (10, 'ASISTENTE', 'Asistente de IA', 'Asistente que explica pantallas y liquidaciones; el motor calcula, la IA explica', now(), now())
ON CONFLICT (idmodulo) DO NOTHING;

INSERT INTO permisos (idpermiso, clave, nmpermiso, modulo, created_at, updated_at)
VALUES (79, 'asistente.usar', 'Usar el asistente de IA', 'Asistente', now(), now())
ON CONFLICT (idpermiso) DO NOTHING;

-- Lo reciben: Administrador de empresa, Liquidador (plantillas y copias de cada empresa) y los roles del equipo de Vetria.
-- No se lo damos a Consulta, Contador, Operador de novedades ni Colaborador: el administrador de cada empresa
-- puede dárselo desde «Roles y permisos».
INSERT INTO rol_permisos (idrol, idpermiso, created_at, updated_at)
SELECT r.idrol, 79, now(), now()
FROM roles r
WHERE r.deleted_at IS NULL
  AND r.nmrol IN ('Administrador de empresa', 'Liquidador', 'Equipo de Vetria', 'Equipo de Vetria (con catálogo)', 'Equipo de Vetria (ve el catálogo)')
ON CONFLICT (idrol, idpermiso) DO NOTHING;

-- Si el seed se corrió antes y la secuencia quedó atrás, se resincroniza.
SELECT setval(pg_get_serial_sequence('permisos', 'idpermiso'), GREATEST((SELECT MAX(idpermiso) FROM permisos), 1));

COMMIT;
