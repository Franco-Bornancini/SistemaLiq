-- Soporte y modalidades de venta.
--  * empresas.modalidad: TERCERIZADA (Vetria liquida) o AUTOGESTION (la empresa opera, Vetria da soporte).
--  * Acción de auditoría ACCESO_SOPORTE: el personal de sistema (superadmin) entró a una empresa
--    en la que no tiene membresía. La registra el middleware de empresa activa, una vez por hora.
-- Sin tablas nuevas: no hace falta activar RLS (las tablas existentes ya lo tienen).
CREATE TYPE "ModalidadEmpresa" AS ENUM ('TERCERIZADA', 'AUTOGESTION');
ALTER TABLE "empresas" ADD COLUMN "modalidad" "ModalidadEmpresa" NOT NULL DEFAULT 'AUTOGESTION';
ALTER TYPE "AccionAuditoria" ADD VALUE 'ACCESO_SOPORTE';
