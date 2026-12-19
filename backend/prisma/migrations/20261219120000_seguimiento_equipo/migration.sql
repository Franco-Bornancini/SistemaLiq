-- Seguimiento de la cartera por miembro del equipo (docs/equipo-vetria-y-cartera.md).
-- Aditiva. Los miembros que ya existen conservan lo que veían: TODAS si tenían alcance «todas las empresas»,
-- ASIGNADAS si no. Los nuevos arrancan en NINGUNA (seguro por defecto).
CREATE TYPE "VistaSeguimiento" AS ENUM ('NINGUNA', 'ASIGNADAS', 'TODAS');
ALTER TABLE "equipo_miembros" ADD COLUMN "vista_seguimiento" "VistaSeguimiento" NOT NULL DEFAULT 'NINGUNA';
UPDATE "equipo_miembros"
SET "vista_seguimiento" = CASE WHEN "alcance_empresas" = 'TODAS_LECTURA' THEN 'TODAS'::"VistaSeguimiento" ELSE 'ASIGNADAS'::"VistaSeguimiento" END;
