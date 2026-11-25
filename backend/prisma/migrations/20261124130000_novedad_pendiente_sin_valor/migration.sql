-- Una novedad PENDIENTE es un borrador incompleto y puede no tener todavía cantidad ni
-- importe. Desde CARGADA en adelante (cargada, observada, aprobada) el valor es obligatorio.
ALTER TABLE "novedades" DROP CONSTRAINT "novedades_valor_chk";
ALTER TABLE "novedades"
  ADD CONSTRAINT "novedades_valor_chk" CHECK (estado = 'PENDIENTE' OR cantidad IS NOT NULL OR importe IS NOT NULL);
