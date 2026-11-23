-- ===========================================================================
-- Lo que Prisma no expresa: vigencias sin superposición (EXCLUDE), CHECKs,
-- únicos parciales, inmutabilidad (triggers) y RLS. Ver docs/modelo-de-datos.md.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 0. Extensión btree_gist (para mezclar "=" y "&&" en un EXCLUDE).
--    En Supabase las extensiones van al schema "extensions"; en un Postgres
--    común se instala en public.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
  ELSE
    CREATE EXTENSION IF NOT EXISTS btree_gist;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. Vigencias: CHECK de rango válido + EXCLUDE sin superposición.
--    Rango: daterange(vigente_desde, vigente_hasta, '[]'), ambos extremos
--    inclusive; vigente_hasta NULL = sin fin. Solo filas no borradas.
--    El índice GiST que crea cada EXCLUDE sirve también para la consulta
--    "vigente a una fecha":  daterange(vigente_desde, vigente_hasta, '[]') @> $fecha::date
-- ---------------------------------------------------------------------------

ALTER TABLE convenio_escalas
  ADD CONSTRAINT convenio_escalas_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT convenio_escalas_sin_superposicion EXCLUDE USING gist (
    idcategoria WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE parametros_legales
  ADD CONSTRAINT parametros_legales_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT parametros_legales_sin_superposicion EXCLUDE USING gist (
    clave WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE concepto_versiones
  ADD CONSTRAINT concepto_versiones_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT concepto_versiones_sin_superposicion EXCLUDE USING gist (
    idconcepto WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE convenio_conceptos
  ADD CONSTRAINT convenio_conceptos_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT convenio_conceptos_sin_superposicion EXCLUDE USING gist (
    idconvenio WITH =,
    idconcepto WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE empresa_conceptos
  ADD CONSTRAINT empresa_conceptos_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT empresa_conceptos_sin_superposicion EXCLUDE USING gist (
    idempresa WITH =,
    idconcepto WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE legajo_condiciones
  ADD CONSTRAINT legajo_condiciones_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT legajo_condiciones_sin_superposicion EXCLUDE USING gist (
    idlegajo WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE legajo_cuentas_bancarias
  ADD CONSTRAINT legajo_cuentas_vigencia_chk CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  ADD CONSTRAINT legajo_cuentas_sin_superposicion EXCLUDE USING gist (
    idlegajo WITH =,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (deleted_at IS NULL);

ALTER TABLE legajo_familiares
  ADD CONSTRAINT legajo_familiares_a_cargo_chk CHECK (a_cargo_hasta IS NULL OR a_cargo_desde IS NULL OR a_cargo_hasta >= a_cargo_desde);

-- ---------------------------------------------------------------------------
-- 2. CHECKs de formato y consistencia
-- ---------------------------------------------------------------------------

ALTER TABLE empresas
  ADD CONSTRAINT empresas_cuit_chk CHECK (cuit ~ '^[0-9]{11}$');

ALTER TABLE sindicatos
  ADD CONSTRAINT sindicatos_cuit_chk CHECK (cuit IS NULL OR cuit ~ '^[0-9]{11}$');

ALTER TABLE bancos
  ADD CONSTRAINT bancos_codigo_chk CHECK (codigo IS NULL OR codigo ~ '^[0-9]{3}$');

ALTER TABLE personas
  ADD CONSTRAINT personas_cuil_chk CHECK (cuil ~ '^[0-9]{11}$');

ALTER TABLE legajo_familiares
  ADD CONSTRAINT legajo_familiares_cuil_chk CHECK (cuil IS NULL OR cuil ~ '^[0-9]{11}$');

ALTER TABLE liquidacion_legajos
  ADD CONSTRAINT liquidacion_legajos_cuil_chk CHECK (cuil ~ '^[0-9]{11}$');

ALTER TABLE legajos
  ADD CONSTRAINT legajos_nrolegajo_chk CHECK (nrolegajo > 0),
  ADD CONSTRAINT legajos_egreso_chk CHECK (fecha_egreso IS NULL OR fecha_egreso >= fecha_ingreso);

ALTER TABLE legajo_cuentas_bancarias
  ADD CONSTRAINT legajo_cuentas_ultimos4_chk CHECK (cbu_ultimos4 ~ '^[0-9]{4}$');

ALTER TABLE legajo_condiciones
  ADD CONSTRAINT legajo_condiciones_horas_chk CHECK (horas_semanales IS NULL OR horas_semanales > 0),
  ADD CONSTRAINT legajo_condiciones_remuneracion_chk CHECK (remuneracion IS NULL OR remuneracion >= 0);

-- Exactamente uno de idempresa / idgrupo.
ALTER TABLE usuario_permiso_congelado
  ADD CONSTRAINT usuario_permiso_congelado_alcance_chk CHECK ((idempresa IS NULL) <> (idgrupo IS NULL));

ALTER TABLE modulos_activos
  ADD CONSTRAINT modulos_activos_alcance_chk CHECK ((idempresa IS NULL) <> (idgrupo IS NULL)),
  ADD CONSTRAINT modulos_activos_rango_chk CHECK (hasta IS NULL OR desde IS NULL OR hasta >= desde);

-- Alcance del concepto coherente con sus columnas.
ALTER TABLE conceptos
  ADD CONSTRAINT conceptos_alcance_chk CHECK (
    (alcance = 'SISTEMA'  AND idconvenio IS NULL     AND idempresa IS NULL) OR
    (alcance = 'CONVENIO' AND idconvenio IS NOT NULL AND idempresa IS NULL) OR
    (alcance = 'EMPRESA'  AND idempresa IS NOT NULL)
  );

ALTER TABLE concepto_versiones
  ADD CONSTRAINT concepto_versiones_decimales_chk CHECK (decimales_redondeo BETWEEN 0 AND 6);

ALTER TABLE concepto_version_bases
  ADD CONSTRAINT concepto_version_bases_signo_chk CHECK (signo IN (-1, 1));

-- Parámetros: el valor que corresponde a su tipo tiene que estar.
ALTER TABLE parametros_legales
  ADD CONSTRAINT parametros_legales_valor_chk CHECK (
    (tipo_valor = 'TEXTO' AND valor_texto IS NOT NULL) OR
    (tipo_valor <> 'TEXTO' AND valor_numerico IS NOT NULL)
  );
ALTER TABLE convenio_concepto_parametros
  ADD CONSTRAINT convenio_concepto_parametros_valor_chk CHECK (
    (tipo_valor = 'TEXTO' AND valor_texto IS NOT NULL) OR
    (tipo_valor <> 'TEXTO' AND valor_numerico IS NOT NULL)
  );
ALTER TABLE empresa_concepto_parametros
  ADD CONSTRAINT empresa_concepto_parametros_valor_chk CHECK (
    (tipo_valor = 'TEXTO' AND valor_texto IS NOT NULL) OR
    (tipo_valor <> 'TEXTO' AND valor_numerico IS NOT NULL)
  );

ALTER TABLE convenio_escalas
  ADD CONSTRAINT convenio_escalas_basico_chk CHECK (basico >= 0);

ALTER TABLE periodos
  ADD CONSTRAINT periodos_mes_chk CHECK (mes BETWEEN 1 AND 12),
  ADD CONSTRAINT periodos_anio_chk CHECK (anio BETWEEN 2000 AND 2100),
  ADD CONSTRAINT periodos_rango_chk CHECK (fecha_hasta >= fecha_desde),
  ADD CONSTRAINT periodos_cierre_chk CHECK (estado <> 'CERRADO' OR cerrado_at IS NOT NULL);

ALTER TABLE novedades
  ADD CONSTRAINT novedades_valor_chk CHECK (cantidad IS NOT NULL OR importe IS NOT NULL),
  ADD CONSTRAINT novedades_rango_chk CHECK (fecha_hasta IS NULL OR fecha_desde IS NULL OR fecha_hasta >= fecha_desde),
  ADD CONSTRAINT novedades_aprobacion_chk CHECK (estado <> 'APROBADA' OR aprobada_at IS NOT NULL);

ALTER TABLE importacion_mapeos
  ADD CONSTRAINT importacion_mapeos_fila_chk CHECK (fila_encabezado >= 1);

ALTER TABLE liquidaciones
  ADD CONSTRAINT liquidaciones_nro_chk CHECK (nro >= 1),
  -- Una liquidación cerrada tiene que tener su versión de reglas congelada.
  ADD CONSTRAINT liquidaciones_cierre_chk CHECK (
    estado <> 'CERRADA' OR (cerrada_at IS NOT NULL AND hash_reglas IS NOT NULL AND reglas_snapshot IS NOT NULL)
  ),
  ADD CONSTRAINT liquidaciones_origen_chk CHECK (idliquidacion_origen IS NULL OR idliquidacion_origen <> idliquidacion);

ALTER TABLE recibos
  ADD CONSTRAINT recibos_numero_chk CHECK (numero > 0);

ALTER TABLE casos_referencia
  ADD CONSTRAINT casos_referencia_mes_chk CHECK (periodo_mes BETWEEN 1 AND 12),
  ADD CONSTRAINT casos_referencia_tolerancia_chk CHECK (tolerancia >= 0),
  ADD CONSTRAINT casos_referencia_demo_chk CHECK (origen <> 'DEMO' OR es_demo);

-- ---------------------------------------------------------------------------
-- 3. Únicos parciales (entre filas no borradas) e índices de origen externo
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX empresas_cuit_uq ON empresas (cuit) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX centros_costo_codigo_uq ON centros_costo (idempresa, codigo) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX convenios_codigo_uq ON convenios (codigo) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX convenio_categorias_codigo_uq ON convenio_categorias (idconvenio, codigo) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX obras_sociales_codigo_uq ON obras_sociales (codigo) WHERE codigo IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX bancos_codigo_uq ON bancos (codigo) WHERE codigo IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX conceptos_sistema_codigo_uq  ON conceptos (codigo)             WHERE alcance = 'SISTEMA'  AND deleted_at IS NULL;
CREATE UNIQUE INDEX conceptos_convenio_codigo_uq ON conceptos (idconvenio, codigo) WHERE alcance = 'CONVENIO' AND deleted_at IS NULL;
CREATE UNIQUE INDEX conceptos_empresa_codigo_uq  ON conceptos (idempresa, codigo)  WHERE alcance = 'EMPRESA'  AND deleted_at IS NULL;

CREATE UNIQUE INDEX tipos_novedad_sistema_codigo_uq ON tipos_novedad (codigo) WHERE idempresa IS NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX tipos_novedad_empresa_codigo_uq ON tipos_novedad (idempresa, codigo) WHERE idempresa IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX modulos_activos_grupo_uq   ON modulos_activos (idmodulo, idgrupo)   WHERE idgrupo IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX modulos_activos_empresa_uq ON modulos_activos (idmodulo, idempresa) WHERE idempresa IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX personas_cuil_uq ON personas (idempresa, cuil) WHERE deleted_at IS NULL;

-- Origen externo (migración desde Seahead u otros): un id externo por empresa y sistema.
CREATE UNIQUE INDEX personas_externo_uq ON personas (idempresa, origen_sistema, id_externo) WHERE id_externo IS NOT NULL;
CREATE UNIQUE INDEX legajos_externo_uq  ON legajos  (idempresa, origen_sistema, id_externo) WHERE id_externo IS NOT NULL;
CREATE UNIQUE INDEX legajo_condiciones_externo_uq ON legajo_condiciones (idempresa, origen_sistema, id_externo) WHERE id_externo IS NOT NULL;
CREATE UNIQUE INDEX novedades_externo_uq ON novedades (idempresa, origen_sistema, id_externo) WHERE id_externo IS NOT NULL;

-- Listados frecuentes de legajos activos por empresa.
CREATE INDEX legajos_activos_idx ON legajos (idempresa, nrolegajo) WHERE deleted_at IS NULL AND fecha_egreso IS NULL;

-- ---------------------------------------------------------------------------
-- 4. registro_actividad: insert-only también en la base.
--    Única excepción: poner en NULL idusuario_actor / idempresa (ON DELETE
--    SET NULL de sus FK), sin tocar ninguna otra columna.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.registro_actividad_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.idusuario_actor IS NULL OR NEW.idusuario_actor = OLD.idusuario_actor)
       AND (NEW.idempresa IS NULL OR NEW.idempresa = OLD.idempresa)
       AND NEW.idregistroactividad = OLD.idregistroactividad
       AND NEW.accion = OLD.accion
       AND NEW.modulo = OLD.modulo
       AND NEW.id_registro = OLD.id_registro
       AND NEW.actor_nombre IS NOT DISTINCT FROM OLD.actor_nombre
       AND NEW.actor_email IS NOT DISTINCT FROM OLD.actor_email
       AND NEW.entidad_nombre IS NOT DISTINCT FROM OLD.entidad_nombre
       AND NEW.cambios IS NOT DISTINCT FROM OLD.cambios
       AND NEW.ip IS NOT DISTINCT FROM OLD.ip
       AND NEW.created_at = OLD.created_at THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'registro_actividad es de solo inserción (% no permitido)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER registro_actividad_inmutable_trg
  BEFORE UPDATE OR DELETE ON registro_actividad
  FOR EACH ROW EXECUTE FUNCTION public.registro_actividad_inmutable();

CREATE OR REPLACE FUNCTION public.registro_actividad_no_truncate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'registro_actividad es de solo inserción (TRUNCATE no permitido)'
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER registro_actividad_no_truncate_trg
  BEFORE TRUNCATE ON registro_actividad
  FOR EACH STATEMENT EXECUTE FUNCTION public.registro_actividad_no_truncate();

-- ---------------------------------------------------------------------------
-- 5. Liquidación cerrada = inmutable.
--    - Cabecera CERRADA: solo puede pasar a REABIERTA, y solo si existe una
--      fila en liquidacion_reaperturas posterior al cierre (reapertura controlada).
--    - Cabecera ANULADA: no se modifica más.
--    - No se borra una liquidación cerrada o anulada.
--    - Hijos (liquidacion_legajos, liquidacion_items, liquidacion_bases): no se
--      insertan, modifican ni borran mientras la cabecera esté CERRADA o ANULADA.
--    Los recibos quedan afuera a propósito: se generan después del cierre.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.liquidaciones_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.estado IN ('CERRADA', 'ANULADA') THEN
      RAISE EXCEPTION 'La liquidación % está % y no se puede borrar', OLD.idliquidacion, OLD.estado
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE
  IF OLD.estado = 'ANULADA' THEN
    RAISE EXCEPTION 'La liquidación % está anulada y no se puede modificar', OLD.idliquidacion
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.estado = 'CERRADA' THEN
    IF NEW.estado <> 'REABIERTA' THEN
      RAISE EXCEPTION 'La liquidación % está cerrada: solo se puede reabrir', OLD.idliquidacion
        USING ERRCODE = 'restrict_violation';
    END IF;
    -- Al reabrir no se toca nada más que el estado (y updated_at).
    IF NEW.idempresa <> OLD.idempresa OR NEW.idperiodo <> OLD.idperiodo OR NEW.tipo <> OLD.tipo
       OR NEW.nro <> OLD.nro
       OR NEW.fecha_pago IS DISTINCT FROM OLD.fecha_pago
       OR NEW.fecha_reglas <> OLD.fecha_reglas
       OR NEW.hash_reglas IS DISTINCT FROM OLD.hash_reglas
       OR NEW.reglas_snapshot IS DISTINCT FROM OLD.reglas_snapshot
       OR NEW.version_motor IS DISTINCT FROM OLD.version_motor
       OR NEW.cerrada_at IS DISTINCT FROM OLD.cerrada_at THEN
      RAISE EXCEPTION 'Al reabrir la liquidación % solo puede cambiar el estado', OLD.idliquidacion
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.liquidacion_reaperturas r
      WHERE r.idliquidacion = OLD.idliquidacion AND r.created_at >= OLD.cerrada_at
    ) THEN
      RAISE EXCEPTION 'Para reabrir la liquidación % hay que registrar antes la reapertura (liquidacion_reaperturas)', OLD.idliquidacion
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER liquidaciones_inmutable_trg
  BEFORE UPDATE OR DELETE ON liquidaciones
  FOR EACH ROW EXECUTE FUNCTION public.liquidaciones_inmutable();

-- Hijos directos de liquidaciones (llevan idliquidacion).
CREATE OR REPLACE FUNCTION public.liquidacion_legajos_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_id bigint;
  v_estado text;
BEGIN
  v_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.idliquidacion ELSE NEW.idliquidacion END;
  SELECT l.estado::text INTO v_estado FROM public.liquidaciones l WHERE l.idliquidacion = v_id;
  IF v_estado IN ('CERRADA', 'ANULADA') THEN
    RAISE EXCEPTION 'La liquidación % está % y su contenido no se puede modificar', v_id, v_estado
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.idliquidacion <> OLD.idliquidacion THEN
    SELECT l.estado::text INTO v_estado FROM public.liquidaciones l WHERE l.idliquidacion = OLD.idliquidacion;
    IF v_estado IN ('CERRADA', 'ANULADA') THEN
      RAISE EXCEPTION 'La liquidación % está % y su contenido no se puede modificar', OLD.idliquidacion, v_estado
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER liquidacion_legajos_inmutable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON liquidacion_legajos
  FOR EACH ROW EXECUTE FUNCTION public.liquidacion_legajos_inmutable();

-- Nietos (llevan idliquidacionlegajo): items y bases.
CREATE OR REPLACE FUNCTION public.liquidacion_detalle_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_ll bigint;
  v_estado text;
  v_idliq bigint;
BEGIN
  v_ll := CASE WHEN TG_OP = 'DELETE' THEN OLD.idliquidacionlegajo ELSE NEW.idliquidacionlegajo END;
  SELECT l.estado::text, l.idliquidacion INTO v_estado, v_idliq
    FROM public.liquidacion_legajos ll
    JOIN public.liquidaciones l ON l.idliquidacion = ll.idliquidacion
   WHERE ll.idliquidacionlegajo = v_ll;
  IF v_estado IN ('CERRADA', 'ANULADA') THEN
    RAISE EXCEPTION 'La liquidación % está % y su detalle no se puede modificar', v_idliq, v_estado
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.idliquidacionlegajo <> OLD.idliquidacionlegajo THEN
    SELECT l.estado::text, l.idliquidacion INTO v_estado, v_idliq
      FROM public.liquidacion_legajos ll
      JOIN public.liquidaciones l ON l.idliquidacion = ll.idliquidacion
     WHERE ll.idliquidacionlegajo = OLD.idliquidacionlegajo;
    IF v_estado IN ('CERRADA', 'ANULADA') THEN
      RAISE EXCEPTION 'La liquidación % está % y su detalle no se puede modificar', v_idliq, v_estado
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER liquidacion_items_inmutable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON liquidacion_items
  FOR EACH ROW EXECUTE FUNCTION public.liquidacion_detalle_inmutable();

CREATE TRIGGER liquidacion_bases_inmutable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON liquidacion_bases
  FOR EACH ROW EXECUTE FUNCTION public.liquidacion_detalle_inmutable();

-- ---------------------------------------------------------------------------
-- 6. Período cerrado: reapertura controlada y novedades congeladas.
--    - CERRADO -> ABIERTO solo con una fila en periodo_reaperturas posterior al cierre.
--    - No se cargan, modifican ni borran novedades de un período cerrado.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.periodos_reapertura_controlada()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.estado = 'CERRADO' AND NEW.estado = 'ABIERTO' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.periodo_reaperturas r
      WHERE r.idperiodo = OLD.idperiodo AND r.created_at >= OLD.cerrado_at
    ) THEN
      RAISE EXCEPTION 'Para reabrir el período % hay que registrar antes la reapertura (periodo_reaperturas)', OLD.idperiodo
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF NEW.idempresa <> OLD.idempresa OR NEW.anio <> OLD.anio OR NEW.mes <> OLD.mes OR NEW.tipo <> OLD.tipo THEN
    RAISE EXCEPTION 'No se puede cambiar empresa, año, mes o tipo de un período existente'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER periodos_reapertura_controlada_trg
  BEFORE UPDATE ON periodos
  FOR EACH ROW EXECUTE FUNCTION public.periodos_reapertura_controlada();

CREATE OR REPLACE FUNCTION public.novedades_periodo_abierto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_estado text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT p.estado::text INTO v_estado FROM public.periodos p WHERE p.idperiodo = OLD.idperiodo;
    IF v_estado = 'CERRADO' THEN
      RAISE EXCEPTION 'El período % está cerrado: sus novedades no se pueden modificar', OLD.idperiodo
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT p.estado::text INTO v_estado FROM public.periodos p WHERE p.idperiodo = NEW.idperiodo;
    IF v_estado = 'CERRADO' THEN
      RAISE EXCEPTION 'El período % está cerrado: no se pueden cargar novedades', NEW.idperiodo
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER novedades_periodo_abierto_trg
  BEFORE INSERT OR UPDATE OR DELETE ON novedades
  FOR EACH ROW EXECUTE FUNCTION public.novedades_periodo_abierto();

-- ---------------------------------------------------------------------------
-- 7. RLS sin políticas en TODAS las tablas de public (incluida
--    _prisma_migrations) + revocar privilegios a los roles de la API REST.
--    El backend se conecta como el dueño de las tablas (postgres), que no
--    está sujeto a RLS; anon/authenticated no ven nada.
--    Toda migración futura que cree tablas tiene que repetir el ENABLE (el
--    event trigger de abajo lo hace solo; verificar-esquema.ts lo controla).
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM authenticated';
  END IF;
END $$;

-- Red de seguridad: toda tabla nueva en public nace con RLS activado.
CREATE OR REPLACE FUNCTION public.rls_automatico()
RETURNS event_trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  obj record;
BEGIN
  FOR obj IN SELECT * FROM pg_event_trigger_ddl_commands()
             WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
               AND schema_name = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', obj.object_identity);
  END LOOP;
END;
$$;

DO $$
BEGIN
  DROP EVENT TRIGGER IF EXISTS vetria_rls_automatico;
  CREATE EVENT TRIGGER vetria_rls_automatico ON ddl_command_end
    WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
    EXECUTE FUNCTION public.rls_automatico();
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sin permiso para crear el event trigger: cada migración debe activar RLS a mano.';
END $$;
