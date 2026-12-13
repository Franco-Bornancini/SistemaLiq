-- Modelo de acceso en dos ramas (docs/modelo-dos-ramas.md).
--  * Equipo de Vetria: miembros, cartera (grupos/empresas) y módulos por miembro. No son miembros de las
--    empresas de los clientes: entran por la cartera y cada entrada se audita.
--  * ACCESO_SOPORTE pasa a ACCESO_EQUIPO (RENAME VALUE: no toca las filas, el historial insert-only queda igual).
--  * Se retiran los roles plantilla "Soporte de liquidación" y "Administrador de cuenta" (baja lógica).
-- Aditiva: nada se borra. Las tablas nuevas nacen con RLS activado.

ALTER TYPE "AccionAuditoria" RENAME VALUE 'ACCESO_SOPORTE' TO 'ACCESO_EQUIPO';
ALTER TYPE "ModuloAuditoria" ADD VALUE 'Equipo';

CREATE TYPE "AmbitoRol" AS ENUM ('EMPRESA', 'EQUIPO');
ALTER TABLE "roles" ADD COLUMN "ambito" "AmbitoRol" NOT NULL DEFAULT 'EMPRESA';

CREATE TABLE "equipo_miembros" (
  "idusuario" INTEGER NOT NULL,
  "idrol" INTEGER NOT NULL,
  "puede_gestionar_empresas" BOOLEAN NOT NULL DEFAULT false,
  "puede_gestionar_grupos" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "equipo_miembros_pkey" PRIMARY KEY ("idusuario"),
  CONSTRAINT "equipo_miembros_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "equipo_miembros_idrol_fkey" FOREIGN KEY ("idrol") REFERENCES "roles"("idrol") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "equipo_cartera" (
  "idequipocartera" SERIAL NOT NULL,
  "idusuario" INTEGER NOT NULL,
  "idgrupo" INTEGER,
  "idempresa" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "equipo_cartera_pkey" PRIMARY KEY ("idequipocartera"),
  CONSTRAINT "equipo_cartera_alcance_chk" CHECK (("idgrupo" IS NULL) <> ("idempresa" IS NULL)),
  CONSTRAINT "equipo_cartera_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "equipo_cartera_idgrupo_fkey" FOREIGN KEY ("idgrupo") REFERENCES "empresas_grupos"("idgrupo") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "equipo_cartera_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "equipo_cartera_idusuario_idx" ON "equipo_cartera"("idusuario");
CREATE UNIQUE INDEX "equipo_cartera_grupo_uq" ON "equipo_cartera"("idusuario", "idgrupo") WHERE "idgrupo" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "equipo_cartera_empresa_uq" ON "equipo_cartera"("idusuario", "idempresa") WHERE "idempresa" IS NOT NULL AND "deleted_at" IS NULL;

CREATE TABLE "equipo_modulos" (
  "idusuario" INTEGER NOT NULL,
  "idmodulo" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "equipo_modulos_pkey" PRIMARY KEY ("idusuario", "idmodulo"),
  CONSTRAINT "equipo_modulos_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "equipo_modulos_idmodulo_fkey" FOREIGN KEY ("idmodulo") REFERENCES "modulos"("idmodulo") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "equipo_miembros" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "equipo_cartera" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "equipo_modulos" ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Datos: retiro de "Soporte de liquidación" y "Administrador de cuenta".
--  * "Administrador de cuenta" -> "Administrador de empresa" (la copia de la misma empresa, o la plantilla
--    en usuario_grupo). El alta de empresas ya no es de los clientes: pasa al equipo de Vetria.
--  * "Soporte de liquidación": se da de baja la membresía (el acceso del equipo ahora es por cartera).
--  * Los roles quedan con deleted_at (los usuarios_* que los referencian siguen siendo válidos para el historial).
-- ---------------------------------------------------------------------------
UPDATE "usuario_grupo" SET "idrol" = (SELECT "idrol" FROM "roles" WHERE "nmrol" = 'Administrador de empresa' AND "idempresa" IS NULL AND "deleted_at" IS NULL ORDER BY "idrol" LIMIT 1)
WHERE "idrol" IN (SELECT "idrol" FROM "roles" WHERE "nmrol" = 'Administrador de cuenta' AND "idempresa" IS NULL)
  AND EXISTS (SELECT 1 FROM "roles" WHERE "nmrol" = 'Administrador de empresa' AND "idempresa" IS NULL AND "deleted_at" IS NULL);

UPDATE "usuario_empresa" ue SET "idrol" = (SELECT r2."idrol" FROM "roles" r2 WHERE r2."idempresa" = ue."idempresa" AND r2."nmrol" = 'Administrador de empresa' AND r2."deleted_at" IS NULL ORDER BY r2."idrol" LIMIT 1)
WHERE ue."idrol" IN (SELECT "idrol" FROM "roles" WHERE "nmrol" = 'Administrador de cuenta' AND "idempresa" IS NOT NULL)
  AND EXISTS (SELECT 1 FROM "roles" r2 WHERE r2."idempresa" = ue."idempresa" AND r2."nmrol" = 'Administrador de empresa' AND r2."deleted_at" IS NULL);

UPDATE "usuario_empresa_permisos" p SET "deleted_at" = now()
WHERE p."deleted_at" IS NULL AND EXISTS (
  SELECT 1 FROM "usuario_empresa" ue JOIN "roles" r ON r."idrol" = ue."idrol"
  WHERE ue."idusuario" = p."idusuario" AND ue."idempresa" = p."idempresa" AND r."nmrol" = 'Soporte de liquidación');
UPDATE "usuario_empresa" SET "deleted_at" = now()
WHERE "deleted_at" IS NULL AND "idrol" IN (SELECT "idrol" FROM "roles" WHERE "nmrol" = 'Soporte de liquidación');
UPDATE "usuario_grupo" SET "deleted_at" = now()
WHERE "deleted_at" IS NULL AND "idrol" IN (SELECT "idrol" FROM "roles" WHERE "nmrol" = 'Soporte de liquidación');

UPDATE "roles" SET "deleted_at" = now() WHERE "nmrol" IN ('Soporte de liquidación', 'Administrador de cuenta') AND "deleted_at" IS NULL;
