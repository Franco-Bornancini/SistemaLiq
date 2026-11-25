-- La vista previa de una importación se guarda entre la revisión y la confirmación:
-- filas ya validadas (novedades candidatas) y resumen. Se limpia al confirmar o descartar.
ALTER TABLE "importaciones" ADD COLUMN "vista_previa" JSONB;
