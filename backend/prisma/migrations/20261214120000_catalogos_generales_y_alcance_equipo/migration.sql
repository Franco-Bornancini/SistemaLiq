-- Catálogos generales con administración propia (docs/convenios-api.md) y alcance de empresas del equipo
-- (docs/modelo-dos-ramas.md). Aditiva: columnas nuevas con valor por defecto; no toca filas existentes.

-- 1) activar/desactivar en los maestros globales que no lo tenían
ALTER TABLE "sindicatos" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "obras_sociales" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "bancos" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "provincias" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "motivos_egreso" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;

-- 2) alcance de empresas por miembro del equipo: CARTERA (como hasta ahora) o TODAS_LECTURA
CREATE TYPE "AlcanceEquipo" AS ENUM ('CARTERA', 'TODAS_LECTURA');
ALTER TABLE "equipo_miembros" ADD COLUMN "alcance_empresas" "AlcanceEquipo" NOT NULL DEFAULT 'CARTERA';
