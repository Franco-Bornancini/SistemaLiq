-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TipoPermisoOverride" AS ENUM ('ALLOW', 'DENY');

-- CreateEnum
CREATE TYPE "AccionAuditoria" AS ENUM ('ALTA', 'MODIFICACION', 'BAJA', 'CONSULTA_SENSIBLE', 'CIERRE', 'REAPERTURA', 'IMPORTACION');

-- CreateEnum
CREATE TYPE "ModuloAuditoria" AS ENUM ('Usuarios', 'Empresas', 'Grupos', 'Roles', 'Modulos', 'Convenios', 'Conceptos', 'Parametros', 'Catalogos', 'Legajos', 'DatosBancarios', 'Documentos', 'Novedades', 'Importaciones', 'Periodos', 'Liquidaciones', 'Recibos');

-- CreateEnum
CREATE TYPE "TipoValorParametro" AS ENUM ('IMPORTE', 'PORCENTAJE', 'CANTIDAD', 'TEXTO', 'BOOLEANO');

-- CreateEnum
CREATE TYPE "AlcanceConcepto" AS ENUM ('SISTEMA', 'CONVENIO', 'EMPRESA');

-- CreateEnum
CREATE TYPE "TipoConcepto" AS ENUM ('REMUNERATIVO', 'NO_REMUNERATIVO', 'DESCUENTO', 'APORTE', 'CONTRIBUCION', 'INFORMATIVO');

-- CreateEnum
CREATE TYPE "ModoRedondeo" AS ENUM ('NINGUNO', 'MATEMATICO', 'BANCARIO', 'ARRIBA', 'ABAJO');

-- CreateEnum
CREATE TYPE "UnidadNovedad" AS ENUM ('DIAS', 'HORAS', 'CANTIDAD', 'IMPORTE');

-- CreateEnum
CREATE TYPE "ModalidadContratacion" AS ENUM ('TIEMPO_INDETERMINADO', 'PLAZO_FIJO', 'EVENTUAL', 'TEMPORADA', 'TIEMPO_PARCIAL', 'OTRA');

-- CreateEnum
CREATE TYPE "TipoJornada" AS ENUM ('COMPLETA', 'PARCIAL', 'REDUCIDA');

-- CreateEnum
CREATE TYPE "TipoRemuneracion" AS ENUM ('MENSUAL', 'JORNAL', 'HORA');

-- CreateEnum
CREATE TYPE "Parentesco" AS ENUM ('CONYUGE', 'CONVIVIENTE', 'HIJO', 'HIJO_CONYUGE', 'MENOR_A_CARGO', 'PADRE_MADRE', 'OTRO');

-- CreateEnum
CREATE TYPE "TipoCuentaBancaria" AS ENUM ('CAJA_AHORRO', 'CUENTA_CORRIENTE', 'CUENTA_SUELDO');

-- CreateEnum
CREATE TYPE "TipoPeriodo" AS ENUM ('MENSUAL', 'PRIMERA_QUINCENA', 'SEGUNDA_QUINCENA');

-- CreateEnum
CREATE TYPE "EstadoPeriodo" AS ENUM ('ABIERTO', 'CERRADO');

-- CreateEnum
CREATE TYPE "EstadoNovedad" AS ENUM ('PENDIENTE', 'CARGADA', 'OBSERVADA', 'APROBADA');

-- CreateEnum
CREATE TYPE "FormatoImportacion" AS ENUM ('XLSX', 'CSV');

-- CreateEnum
CREATE TYPE "EstadoImportacion" AS ENUM ('PROCESANDO', 'VISTA_PREVIA', 'CONFIRMADA', 'DESHECHA', 'ERROR');

-- CreateEnum
CREATE TYPE "SeveridadImportacion" AS ENUM ('ERROR', 'ADVERTENCIA');

-- CreateEnum
CREATE TYPE "TipoLiquidacion" AS ENUM ('ORDINARIA', 'COMPLEMENTARIA', 'SAC', 'VACACIONES', 'FINAL', 'RETROACTIVO');

-- CreateEnum
CREATE TYPE "EstadoLiquidacion" AS ENUM ('PRELIQUIDADA', 'CERRADA', 'REABIERTA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoLiquidacionLegajo" AS ENUM ('CALCULADO', 'CON_ERROR', 'EXCLUIDO');

-- CreateEnum
CREATE TYPE "EstadoRecibo" AS ENUM ('GENERADO', 'ENVIADO', 'FIRMADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "OrigenCasoReferencia" AS ENUM ('SEAHEAD', 'MANUAL', 'DEMO');

-- CreateTable
CREATE TABLE "empresas_grupos" (
    "idgrupo" SERIAL NOT NULL,
    "nmgrupo" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "empresas_grupos_pkey" PRIMARY KEY ("idgrupo")
);

-- CreateTable
CREATE TABLE "empresas" (
    "idempresa" SERIAL NOT NULL,
    "idgrupo" INTEGER NOT NULL,
    "nmempresa" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL,
    "cuit" VARCHAR(11) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "idcondicioniva" INTEGER,
    "actividad_codigo" TEXT,
    "actividad_descripcion" TEXT,
    "fecha_inicio_actividades" DATE,
    "nro_inscripcion" TEXT,
    "dom_calle" TEXT,
    "dom_numero" TEXT,
    "dom_piso" TEXT,
    "dom_dpto" TEXT,
    "codpostal" TEXT,
    "idpais" BIGINT,
    "idprovincia" BIGINT,
    "idlocalidad" BIGINT,
    "telefono" TEXT,
    "email" TEXT,
    "logo_url" TEXT,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "empresas_pkey" PRIMARY KEY ("idempresa")
);

-- CreateTable
CREATE TABLE "establecimientos" (
    "idestablecimiento" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "codigo" TEXT,
    "nmestablecimiento" TEXT NOT NULL,
    "dom_calle" TEXT,
    "dom_numero" TEXT,
    "codpostal" TEXT,
    "idprovincia" BIGINT,
    "idlocalidad" BIGINT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "establecimientos_pkey" PRIMARY KEY ("idestablecimiento")
);

-- CreateTable
CREATE TABLE "centros_costo" (
    "idcentrocosto" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmcentrocosto" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "centros_costo_pkey" PRIMARY KEY ("idcentrocosto")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "idusuario" SERIAL NOT NULL,
    "auth_id" TEXT,
    "nmusuario" TEXT NOT NULL,
    "nombre_completo" TEXT,
    "email" TEXT NOT NULL,
    "dni" TEXT,
    "telefono" TEXT,
    "foto_url" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "es_superadmin" BOOLEAN NOT NULL DEFAULT false,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "last_sign_in_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("idusuario")
);

-- CreateTable
CREATE TABLE "roles" (
    "idrol" SERIAL NOT NULL,
    "nmrol" TEXT NOT NULL,
    "idempresa" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("idrol")
);

-- CreateTable
CREATE TABLE "permisos" (
    "idpermiso" SERIAL NOT NULL,
    "clave" TEXT NOT NULL,
    "nmpermiso" TEXT NOT NULL,
    "modulo" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "permisos_pkey" PRIMARY KEY ("idpermiso")
);

-- CreateTable
CREATE TABLE "rol_permisos" (
    "idrol" INTEGER NOT NULL,
    "idpermiso" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "rol_permisos_pkey" PRIMARY KEY ("idrol","idpermiso")
);

-- CreateTable
CREATE TABLE "usuario_empresa" (
    "idusuario" INTEGER NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idrol" INTEGER NOT NULL,
    "congelado" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "usuario_empresa_pkey" PRIMARY KEY ("idusuario","idempresa")
);

-- CreateTable
CREATE TABLE "usuario_grupo" (
    "idusuario" INTEGER NOT NULL,
    "idgrupo" INTEGER NOT NULL,
    "idrol" INTEGER NOT NULL,
    "congelado" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "usuario_grupo_pkey" PRIMARY KEY ("idusuario","idgrupo")
);

-- CreateTable
CREATE TABLE "usuario_empresa_permisos" (
    "idusuario" INTEGER NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idpermiso" INTEGER NOT NULL,
    "tipo" "TipoPermisoOverride" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "usuario_empresa_permisos_pkey" PRIMARY KEY ("idusuario","idempresa","idpermiso")
);

-- CreateTable
CREATE TABLE "usuario_permiso_congelado" (
    "idusuariopermisocongelado" SERIAL NOT NULL,
    "idusuario" INTEGER NOT NULL,
    "idempresa" INTEGER,
    "idgrupo" INTEGER,
    "idpermiso" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_permiso_congelado_pkey" PRIMARY KEY ("idusuariopermisocongelado")
);

-- CreateTable
CREATE TABLE "modulos" (
    "idmodulo" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmmodulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "modulos_pkey" PRIMARY KEY ("idmodulo")
);

-- CreateTable
CREATE TABLE "modulos_activos" (
    "idmoduloactivo" SERIAL NOT NULL,
    "idmodulo" INTEGER NOT NULL,
    "idgrupo" INTEGER,
    "idempresa" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "desde" DATE,
    "hasta" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "modulos_activos_pkey" PRIMARY KEY ("idmoduloactivo")
);

-- CreateTable
CREATE TABLE "registro_actividad" (
    "idregistroactividad" BIGSERIAL NOT NULL,
    "idempresa" INTEGER,
    "idusuario_actor" INTEGER,
    "actor_nombre" TEXT,
    "actor_email" TEXT,
    "accion" "AccionAuditoria" NOT NULL,
    "modulo" "ModuloAuditoria" NOT NULL,
    "id_registro" BIGINT NOT NULL,
    "entidad_nombre" TEXT,
    "cambios" JSONB,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registro_actividad_pkey" PRIMARY KEY ("idregistroactividad")
);

-- CreateTable
CREATE TABLE "paises" (
    "idpais" BIGSERIAL NOT NULL,
    "nmpais" TEXT NOT NULL,
    "siglas" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "paises_pkey" PRIMARY KEY ("idpais")
);

-- CreateTable
CREATE TABLE "provincias" (
    "idprovincia" BIGSERIAL NOT NULL,
    "idpais" BIGINT NOT NULL,
    "nmprovincia" TEXT NOT NULL,
    "siglas" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "provincias_pkey" PRIMARY KEY ("idprovincia")
);

-- CreateTable
CREATE TABLE "localidades" (
    "idlocalidad" BIGSERIAL NOT NULL,
    "idprovincia" BIGINT NOT NULL,
    "nmlocalidad" TEXT NOT NULL,
    "codpostal" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "localidades_pkey" PRIMARY KEY ("idlocalidad")
);

-- CreateTable
CREATE TABLE "condiciones_iva" (
    "idcondicioniva" INTEGER NOT NULL,
    "nmcondicioniva" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "condiciones_iva_pkey" PRIMARY KEY ("idcondicioniva")
);

-- CreateTable
CREATE TABLE "estados_civiles" (
    "idestadocivil" INTEGER NOT NULL,
    "nmestadocivil" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "estados_civiles_pkey" PRIMARY KEY ("idestadocivil")
);

-- CreateTable
CREATE TABLE "obras_sociales" (
    "idobrasocial" SERIAL NOT NULL,
    "codigo" TEXT,
    "nmobrasocial" TEXT NOT NULL,
    "sigla" TEXT,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "obras_sociales_pkey" PRIMARY KEY ("idobrasocial")
);

-- CreateTable
CREATE TABLE "sindicatos" (
    "idsindicato" SERIAL NOT NULL,
    "codigo" TEXT,
    "nmsindicato" TEXT NOT NULL,
    "sigla" TEXT,
    "cuit" VARCHAR(11),
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "sindicatos_pkey" PRIMARY KEY ("idsindicato")
);

-- CreateTable
CREATE TABLE "bancos" (
    "idbanco" SERIAL NOT NULL,
    "codigo" VARCHAR(3),
    "nmbanco" TEXT NOT NULL,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "bancos_pkey" PRIMARY KEY ("idbanco")
);

-- CreateTable
CREATE TABLE "motivos_egreso" (
    "idmotivoegreso" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmmotivoegreso" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "motivos_egreso_pkey" PRIMARY KEY ("idmotivoegreso")
);

-- CreateTable
CREATE TABLE "convenios" (
    "idconvenio" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmconvenio" TEXT NOT NULL,
    "rubro" TEXT,
    "idsindicato" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "convenios_pkey" PRIMARY KEY ("idconvenio")
);

-- CreateTable
CREATE TABLE "convenio_categorias" (
    "idcategoria" SERIAL NOT NULL,
    "idconvenio" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmcategoria" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "convenio_categorias_pkey" PRIMARY KEY ("idcategoria")
);

-- CreateTable
CREATE TABLE "convenio_escalas" (
    "idescala" BIGSERIAL NOT NULL,
    "idcategoria" INTEGER NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "basico" DECIMAL(15,2) NOT NULL,
    "tipo_valor" "TipoRemuneracion" NOT NULL DEFAULT 'MENSUAL',
    "origen" TEXT,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "convenio_escalas_pkey" PRIMARY KEY ("idescala")
);

-- CreateTable
CREATE TABLE "convenio_escala_valores" (
    "idescalavalor" BIGSERIAL NOT NULL,
    "idescala" BIGINT NOT NULL,
    "clave" TEXT NOT NULL,
    "descripcion" TEXT,
    "tipo_valor" "TipoValorParametro" NOT NULL,
    "valor" DECIMAL(18,6) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "convenio_escala_valores_pkey" PRIMARY KEY ("idescalavalor")
);

-- CreateTable
CREATE TABLE "parametros_legales" (
    "idparametro" BIGSERIAL NOT NULL,
    "clave" TEXT NOT NULL,
    "descripcion" TEXT,
    "tipo_valor" "TipoValorParametro" NOT NULL,
    "valor_numerico" DECIMAL(18,6),
    "valor_texto" TEXT,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "fuente" TEXT,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "parametros_legales_pkey" PRIMARY KEY ("idparametro")
);

-- CreateTable
CREATE TABLE "conceptos" (
    "idconcepto" BIGSERIAL NOT NULL,
    "alcance" "AlcanceConcepto" NOT NULL,
    "idconvenio" INTEGER,
    "idempresa" INTEGER,
    "codigo" TEXT NOT NULL,
    "nmconcepto" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "conceptos_pkey" PRIMARY KEY ("idconcepto")
);

-- CreateTable
CREATE TABLE "concepto_versiones" (
    "idconceptoversion" BIGSERIAL NOT NULL,
    "idconcepto" BIGINT NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "descripcion" TEXT NOT NULL,
    "tipo" "TipoConcepto" NOT NULL,
    "formula" TEXT,
    "formula_cantidad" TEXT,
    "condicion" TEXT,
    "orden_calculo" INTEGER NOT NULL DEFAULT 0,
    "imprime_recibo" BOOLEAN NOT NULL DEFAULT true,
    "modo_redondeo" "ModoRedondeo" NOT NULL DEFAULT 'MATEMATICO',
    "decimales_redondeo" SMALLINT NOT NULL DEFAULT 2,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "concepto_versiones_pkey" PRIMARY KEY ("idconceptoversion")
);

-- CreateTable
CREATE TABLE "bases_imponibles" (
    "idbase" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nmbase" TEXT NOT NULL,
    "descripcion" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "bases_imponibles_pkey" PRIMARY KEY ("idbase")
);

-- CreateTable
CREATE TABLE "concepto_version_bases" (
    "idconceptoversion" BIGINT NOT NULL,
    "idbase" INTEGER NOT NULL,
    "signo" SMALLINT NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "concepto_version_bases_pkey" PRIMARY KEY ("idconceptoversion","idbase")
);

-- CreateTable
CREATE TABLE "concepto_version_dependencias" (
    "idconceptoversion" BIGINT NOT NULL,
    "idconceptodepende" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "concepto_version_dependencias_pkey" PRIMARY KEY ("idconceptoversion","idconceptodepende")
);

-- CreateTable
CREATE TABLE "convenio_conceptos" (
    "idconvenioconcepto" BIGSERIAL NOT NULL,
    "idconvenio" INTEGER NOT NULL,
    "idconcepto" BIGINT NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "convenio_conceptos_pkey" PRIMARY KEY ("idconvenioconcepto")
);

-- CreateTable
CREATE TABLE "convenio_concepto_parametros" (
    "idconvenioconceptoparametro" BIGSERIAL NOT NULL,
    "idconvenioconcepto" BIGINT NOT NULL,
    "clave" TEXT NOT NULL,
    "tipo_valor" "TipoValorParametro" NOT NULL,
    "valor_numerico" DECIMAL(18,6),
    "valor_texto" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "convenio_concepto_parametros_pkey" PRIMARY KEY ("idconvenioconceptoparametro")
);

-- CreateTable
CREATE TABLE "empresa_conceptos" (
    "idempresaconcepto" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idconcepto" BIGINT NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "formula" TEXT,
    "descripcion" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "empresa_conceptos_pkey" PRIMARY KEY ("idempresaconcepto")
);

-- CreateTable
CREATE TABLE "empresa_concepto_parametros" (
    "idempresaconceptoparametro" BIGSERIAL NOT NULL,
    "idempresaconcepto" BIGINT NOT NULL,
    "clave" TEXT NOT NULL,
    "tipo_valor" "TipoValorParametro" NOT NULL,
    "valor_numerico" DECIMAL(18,6),
    "valor_texto" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "empresa_concepto_parametros_pkey" PRIMARY KEY ("idempresaconceptoparametro")
);

-- CreateTable
CREATE TABLE "tipos_novedad" (
    "idtiponovedad" SERIAL NOT NULL,
    "idempresa" INTEGER,
    "codigo" TEXT NOT NULL,
    "nmtiponovedad" TEXT NOT NULL,
    "unidad" "UnidadNovedad" NOT NULL,
    "idconcepto" BIGINT,
    "clave_regla" TEXT,
    "requiere_rango" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tipos_novedad_pkey" PRIMARY KEY ("idtiponovedad")
);

-- CreateTable
CREATE TABLE "personas" (
    "idpersona" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "apellido" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo_documento" TEXT NOT NULL DEFAULT 'DNI',
    "nro_documento" TEXT NOT NULL,
    "cuil" VARCHAR(11) NOT NULL,
    "fecha_nacimiento" DATE,
    "sexo" TEXT,
    "idestadocivil" INTEGER,
    "idnacionalidad" BIGINT,
    "calle" TEXT,
    "calle_numero" TEXT,
    "calle_piso" TEXT,
    "calle_dpto" TEXT,
    "codpostal" TEXT,
    "idpais" BIGINT,
    "idprovincia" BIGINT,
    "idlocalidad" BIGINT,
    "telefono" TEXT,
    "email" TEXT,
    "origen_sistema" TEXT,
    "id_externo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "personas_pkey" PRIMARY KEY ("idpersona")
);

-- CreateTable
CREATE TABLE "legajos" (
    "idlegajo" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idpersona" BIGINT NOT NULL,
    "nrolegajo" INTEGER NOT NULL,
    "fecha_ingreso" DATE NOT NULL,
    "fecha_antiguedad" DATE,
    "fecha_egreso" DATE,
    "idmotivoegreso" INTEGER,
    "obs_egreso" TEXT,
    "obs" TEXT,
    "origen_sistema" TEXT,
    "id_externo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "legajos_pkey" PRIMARY KEY ("idlegajo")
);

-- CreateTable
CREATE TABLE "puestos" (
    "idpuesto" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "nmpuesto" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "puestos_pkey" PRIMARY KEY ("idpuesto")
);

-- CreateTable
CREATE TABLE "legajo_condiciones" (
    "idlegajocondicion" BIGSERIAL NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "idconvenio" INTEGER,
    "idcategoria" INTEGER,
    "idpuesto" BIGINT,
    "modalidad" "ModalidadContratacion" NOT NULL DEFAULT 'TIEMPO_INDETERMINADO',
    "jornada" "TipoJornada" NOT NULL DEFAULT 'COMPLETA',
    "horas_semanales" DECIMAL(6,2),
    "tipo_remuneracion" "TipoRemuneracion" NOT NULL DEFAULT 'MENSUAL',
    "remuneracion" DECIMAL(15,2),
    "idestablecimiento" BIGINT,
    "idcentrocosto" BIGINT,
    "idobrasocial" INTEGER,
    "idsindicato" INTEGER,
    "afiliado_sindical" BOOLEAN NOT NULL DEFAULT false,
    "motivo_cambio" TEXT,
    "origen_sistema" TEXT,
    "id_externo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "legajo_condiciones_pkey" PRIMARY KEY ("idlegajocondicion")
);

-- CreateTable
CREATE TABLE "legajo_familiares" (
    "idlegajofamiliar" BIGSERIAL NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "parentesco" "Parentesco" NOT NULL,
    "apellido" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "nro_documento" TEXT,
    "cuil" VARCHAR(11),
    "fecha_nacimiento" DATE,
    "discapacidad" BOOLEAN NOT NULL DEFAULT false,
    "a_cargo" BOOLEAN NOT NULL DEFAULT false,
    "a_cargo_desde" DATE,
    "a_cargo_hasta" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "legajo_familiares_pkey" PRIMARY KEY ("idlegajofamiliar")
);

-- CreateTable
CREATE TABLE "legajo_cuentas_bancarias" (
    "idlegajocuenta" BIGSERIAL NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "idbanco" INTEGER,
    "tipo_cuenta" "TipoCuentaBancaria" NOT NULL DEFAULT 'CUENTA_SUELDO',
    "cbu_cifrado" TEXT NOT NULL,
    "alias_cifrado" TEXT,
    "cbu_ultimos4" VARCHAR(4) NOT NULL,
    "clave_id" TEXT NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "vigente_hasta" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "legajo_cuentas_bancarias_pkey" PRIMARY KEY ("idlegajocuenta")
);

-- CreateTable
CREATE TABLE "legajo_documentos" (
    "idlegajodocumento" BIGSERIAL NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nmarchivo" TEXT NOT NULL,
    "storage_bucket" TEXT NOT NULL,
    "storage_path" TEXT NOT NULL,
    "mime_type" TEXT,
    "tamanio_bytes" INTEGER,
    "sha256" TEXT,
    "idusuario_sube" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "legajo_documentos_pkey" PRIMARY KEY ("idlegajodocumento")
);

-- CreateTable
CREATE TABLE "periodos" (
    "idperiodo" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "tipo" "TipoPeriodo" NOT NULL DEFAULT 'MENSUAL',
    "fecha_desde" DATE NOT NULL,
    "fecha_hasta" DATE NOT NULL,
    "estado" "EstadoPeriodo" NOT NULL DEFAULT 'ABIERTO',
    "cerrado_at" TIMESTAMP(3),
    "idusuario_cierra" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "periodos_pkey" PRIMARY KEY ("idperiodo")
);

-- CreateTable
CREATE TABLE "periodo_reaperturas" (
    "idperiodoreapertura" BIGSERIAL NOT NULL,
    "idperiodo" BIGINT NOT NULL,
    "idusuario" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "periodo_reaperturas_pkey" PRIMARY KEY ("idperiodoreapertura")
);

-- CreateTable
CREATE TABLE "novedades" (
    "idnovedad" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idperiodo" BIGINT NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "idtiponovedad" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,4),
    "importe" DECIMAL(15,2),
    "fecha_desde" DATE,
    "fecha_hasta" DATE,
    "estado" "EstadoNovedad" NOT NULL DEFAULT 'CARGADA',
    "observacion" TEXT,
    "idimportacion" BIGINT,
    "fila_importacion" INTEGER,
    "idusuario_carga" INTEGER,
    "idusuario_aprueba" INTEGER,
    "aprobada_at" TIMESTAMP(3),
    "origen_sistema" TEXT,
    "id_externo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "novedades_pkey" PRIMARY KEY ("idnovedad")
);

-- CreateTable
CREATE TABLE "importacion_mapeos" (
    "idimportacionmapeo" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "nmmapeo" TEXT NOT NULL,
    "formato" "FormatoImportacion" NOT NULL,
    "hoja" TEXT,
    "fila_encabezado" INTEGER NOT NULL DEFAULT 1,
    "mapeo" JSONB NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "importacion_mapeos_pkey" PRIMARY KEY ("idimportacionmapeo")
);

-- CreateTable
CREATE TABLE "importaciones" (
    "idimportacion" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idperiodo" BIGINT NOT NULL,
    "idimportacionmapeo" BIGINT,
    "nmarchivo" TEXT NOT NULL,
    "storage_path" TEXT,
    "sha256" TEXT,
    "estado" "EstadoImportacion" NOT NULL DEFAULT 'PROCESANDO',
    "filas_total" INTEGER NOT NULL DEFAULT 0,
    "filas_ok" INTEGER NOT NULL DEFAULT 0,
    "filas_observadas" INTEGER NOT NULL DEFAULT 0,
    "filas_error" INTEGER NOT NULL DEFAULT 0,
    "idusuario" INTEGER NOT NULL,
    "confirmada_at" TIMESTAMP(3),
    "deshecha_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "importaciones_pkey" PRIMARY KEY ("idimportacion")
);

-- CreateTable
CREATE TABLE "importacion_errores" (
    "idimportacionerror" BIGSERIAL NOT NULL,
    "idimportacion" BIGINT NOT NULL,
    "fila" INTEGER NOT NULL,
    "columna" TEXT,
    "severidad" "SeveridadImportacion" NOT NULL DEFAULT 'ERROR',
    "codigo" TEXT NOT NULL,
    "mensaje" TEXT NOT NULL,
    "valor" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacion_errores_pkey" PRIMARY KEY ("idimportacionerror")
);

-- CreateTable
CREATE TABLE "liquidaciones" (
    "idliquidacion" BIGSERIAL NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idperiodo" BIGINT NOT NULL,
    "tipo" "TipoLiquidacion" NOT NULL,
    "nro" SMALLINT NOT NULL DEFAULT 1,
    "descripcion" TEXT,
    "fecha_pago" DATE,
    "estado" "EstadoLiquidacion" NOT NULL DEFAULT 'PRELIQUIDADA',
    "fecha_reglas" DATE NOT NULL,
    "version_motor" TEXT,
    "hash_reglas" TEXT,
    "reglas_snapshot" JSONB,
    "idliquidacion_origen" BIGINT,
    "idusuario_crea" INTEGER,
    "calculada_at" TIMESTAMP(3),
    "cerrada_at" TIMESTAMP(3),
    "idusuario_cierra" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "liquidaciones_pkey" PRIMARY KEY ("idliquidacion")
);

-- CreateTable
CREATE TABLE "liquidacion_reaperturas" (
    "idliquidacionreapertura" BIGSERIAL NOT NULL,
    "idliquidacion" BIGINT NOT NULL,
    "idusuario" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "snapshot_anterior" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidacion_reaperturas_pkey" PRIMARY KEY ("idliquidacionreapertura")
);

-- CreateTable
CREATE TABLE "liquidacion_legajos" (
    "idliquidacionlegajo" BIGSERIAL NOT NULL,
    "idliquidacion" BIGINT NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "idlegajo" BIGINT NOT NULL,
    "estado" "EstadoLiquidacionLegajo" NOT NULL DEFAULT 'CALCULADO',
    "nrolegajo" INTEGER NOT NULL,
    "apellido_nombre" TEXT NOT NULL,
    "cuil" VARCHAR(11) NOT NULL,
    "idlegajocondicion" BIGINT,
    "condiciones_snapshot" JSONB NOT NULL,
    "datos_recibo_snapshot" JSONB NOT NULL,
    "entradas" JSONB NOT NULL,
    "total_remunerativo" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_no_remunerativo" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_descuentos" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "neto" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_contribuciones" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "errores" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "liquidacion_legajos_pkey" PRIMARY KEY ("idliquidacionlegajo")
);

-- CreateTable
CREATE TABLE "liquidacion_items" (
    "iditem" BIGSERIAL NOT NULL,
    "idliquidacionlegajo" BIGINT NOT NULL,
    "idconcepto" BIGINT,
    "idconceptoversion" BIGINT,
    "codigo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "tipo" "TipoConcepto" NOT NULL,
    "imprime_recibo" BOOLEAN NOT NULL,
    "orden" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,4),
    "valor_unitario" DECIMAL(15,4),
    "porcentaje" DECIMAL(9,6),
    "base" DECIMAL(15,2),
    "importe" DECIMAL(15,2) NOT NULL,
    "importe_sin_redondeo" DECIMAL(20,6),
    "formula" TEXT,
    "entradas" JSONB NOT NULL,
    "bases" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidacion_items_pkey" PRIMARY KEY ("iditem")
);

-- CreateTable
CREATE TABLE "liquidacion_bases" (
    "idliquidacionlegajo" BIGINT NOT NULL,
    "idbase" INTEGER NOT NULL,
    "codigo_base" TEXT NOT NULL,
    "importe" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidacion_bases_pkey" PRIMARY KEY ("idliquidacionlegajo","idbase")
);

-- CreateTable
CREATE TABLE "recibos" (
    "idrecibo" BIGSERIAL NOT NULL,
    "idliquidacionlegajo" BIGINT NOT NULL,
    "idempresa" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "storage_bucket" TEXT,
    "storage_path" TEXT,
    "sha256" TEXT,
    "estado" "EstadoRecibo" NOT NULL DEFAULT 'GENERADO',
    "generado_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firmado_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recibos_pkey" PRIMARY KEY ("idrecibo")
);

-- CreateTable
CREATE TABLE "casos_referencia" (
    "idcaso" BIGSERIAL NOT NULL,
    "idconvenio" INTEGER,
    "idempresa" INTEGER,
    "nmcaso" TEXT NOT NULL,
    "descripcion" TEXT,
    "origen" "OrigenCasoReferencia" NOT NULL,
    "es_demo" BOOLEAN NOT NULL DEFAULT false,
    "tipo_liquidacion" "TipoLiquidacion" NOT NULL DEFAULT 'ORDINARIA',
    "periodo_anio" SMALLINT NOT NULL,
    "periodo_mes" SMALLINT NOT NULL,
    "fecha_reglas" DATE NOT NULL,
    "entrada" JSONB NOT NULL,
    "reglas" JSONB,
    "neto_esperado" DECIMAL(15,2) NOT NULL,
    "items_esperados" JSONB,
    "tolerancia" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "casos_referencia_pkey" PRIMARY KEY ("idcaso")
);

-- CreateIndex
CREATE INDEX "empresas_idgrupo_idx" ON "empresas"("idgrupo");

-- CreateIndex
CREATE INDEX "establecimientos_idempresa_idx" ON "establecimientos"("idempresa");

-- CreateIndex
CREATE INDEX "centros_costo_idempresa_idx" ON "centros_costo"("idempresa");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_auth_id_key" ON "usuarios"("auth_id");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_dni_key" ON "usuarios"("dni");

-- CreateIndex
CREATE INDEX "roles_idempresa_idx" ON "roles"("idempresa");

-- CreateIndex
CREATE UNIQUE INDEX "permisos_clave_key" ON "permisos"("clave");

-- CreateIndex
CREATE INDEX "usuario_empresa_idempresa_idx" ON "usuario_empresa"("idempresa");

-- CreateIndex
CREATE INDEX "usuario_grupo_idgrupo_idx" ON "usuario_grupo"("idgrupo");

-- CreateIndex
CREATE INDEX "usuario_permiso_congelado_idusuario_idempresa_idx" ON "usuario_permiso_congelado"("idusuario", "idempresa");

-- CreateIndex
CREATE INDEX "usuario_permiso_congelado_idusuario_idgrupo_idx" ON "usuario_permiso_congelado"("idusuario", "idgrupo");

-- CreateIndex
CREATE UNIQUE INDEX "modulos_codigo_key" ON "modulos"("codigo");

-- CreateIndex
CREATE INDEX "registro_actividad_modulo_idx" ON "registro_actividad"("modulo");

-- CreateIndex
CREATE INDEX "registro_actividad_idusuario_actor_idx" ON "registro_actividad"("idusuario_actor");

-- CreateIndex
CREATE INDEX "registro_actividad_idempresa_created_at_idx" ON "registro_actividad"("idempresa", "created_at");

-- CreateIndex
CREATE INDEX "registro_actividad_created_at_idx" ON "registro_actividad"("created_at");

-- CreateIndex
CREATE INDEX "provincias_idpais_idx" ON "provincias"("idpais");

-- CreateIndex
CREATE INDEX "localidades_idprovincia_idx" ON "localidades"("idprovincia");

-- CreateIndex
CREATE UNIQUE INDEX "motivos_egreso_codigo_key" ON "motivos_egreso"("codigo");

-- CreateIndex
CREATE INDEX "convenio_categorias_idconvenio_idx" ON "convenio_categorias"("idconvenio");

-- CreateIndex
CREATE INDEX "convenio_escalas_idcategoria_vigente_desde_idx" ON "convenio_escalas"("idcategoria", "vigente_desde");

-- CreateIndex
CREATE UNIQUE INDEX "convenio_escala_valores_idescala_clave_key" ON "convenio_escala_valores"("idescala", "clave");

-- CreateIndex
CREATE INDEX "parametros_legales_clave_vigente_desde_idx" ON "parametros_legales"("clave", "vigente_desde");

-- CreateIndex
CREATE INDEX "conceptos_idconvenio_idx" ON "conceptos"("idconvenio");

-- CreateIndex
CREATE INDEX "conceptos_idempresa_idx" ON "conceptos"("idempresa");

-- CreateIndex
CREATE INDEX "concepto_versiones_idconcepto_vigente_desde_idx" ON "concepto_versiones"("idconcepto", "vigente_desde");

-- CreateIndex
CREATE UNIQUE INDEX "bases_imponibles_codigo_key" ON "bases_imponibles"("codigo");

-- CreateIndex
CREATE INDEX "convenio_conceptos_idconvenio_idx" ON "convenio_conceptos"("idconvenio");

-- CreateIndex
CREATE UNIQUE INDEX "convenio_concepto_parametros_idconvenioconcepto_clave_key" ON "convenio_concepto_parametros"("idconvenioconcepto", "clave");

-- CreateIndex
CREATE INDEX "empresa_conceptos_idempresa_idx" ON "empresa_conceptos"("idempresa");

-- CreateIndex
CREATE UNIQUE INDEX "empresa_concepto_parametros_idempresaconcepto_clave_key" ON "empresa_concepto_parametros"("idempresaconcepto", "clave");

-- CreateIndex
CREATE INDEX "tipos_novedad_idempresa_idx" ON "tipos_novedad"("idempresa");

-- CreateIndex
CREATE INDEX "personas_idempresa_apellido_idx" ON "personas"("idempresa", "apellido");

-- CreateIndex
CREATE UNIQUE INDEX "personas_idpersona_idempresa_key" ON "personas"("idpersona", "idempresa");

-- CreateIndex
CREATE INDEX "legajos_idpersona_idx" ON "legajos"("idpersona");

-- CreateIndex
CREATE UNIQUE INDEX "legajos_idempresa_nrolegajo_key" ON "legajos"("idempresa", "nrolegajo");

-- CreateIndex
CREATE UNIQUE INDEX "legajos_idlegajo_idempresa_key" ON "legajos"("idlegajo", "idempresa");

-- CreateIndex
CREATE INDEX "puestos_idempresa_idx" ON "puestos"("idempresa");

-- CreateIndex
CREATE INDEX "legajo_condiciones_idempresa_idx" ON "legajo_condiciones"("idempresa");

-- CreateIndex
CREATE INDEX "legajo_condiciones_idlegajo_vigente_desde_idx" ON "legajo_condiciones"("idlegajo", "vigente_desde");

-- CreateIndex
CREATE INDEX "legajo_familiares_idlegajo_idx" ON "legajo_familiares"("idlegajo");

-- CreateIndex
CREATE INDEX "legajo_cuentas_bancarias_idlegajo_idx" ON "legajo_cuentas_bancarias"("idlegajo");

-- CreateIndex
CREATE INDEX "legajo_documentos_idlegajo_idx" ON "legajo_documentos"("idlegajo");

-- CreateIndex
CREATE UNIQUE INDEX "periodos_idempresa_anio_mes_tipo_key" ON "periodos"("idempresa", "anio", "mes", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "periodos_idperiodo_idempresa_key" ON "periodos"("idperiodo", "idempresa");

-- CreateIndex
CREATE INDEX "periodo_reaperturas_idperiodo_idx" ON "periodo_reaperturas"("idperiodo");

-- CreateIndex
CREATE INDEX "novedades_idempresa_idperiodo_estado_idx" ON "novedades"("idempresa", "idperiodo", "estado");

-- CreateIndex
CREATE INDEX "novedades_idlegajo_idperiodo_idx" ON "novedades"("idlegajo", "idperiodo");

-- CreateIndex
CREATE INDEX "novedades_idimportacion_idx" ON "novedades"("idimportacion");

-- CreateIndex
CREATE INDEX "importacion_mapeos_idempresa_idx" ON "importacion_mapeos"("idempresa");

-- CreateIndex
CREATE INDEX "importaciones_idempresa_idperiodo_idx" ON "importaciones"("idempresa", "idperiodo");

-- CreateIndex
CREATE INDEX "importacion_errores_idimportacion_fila_idx" ON "importacion_errores"("idimportacion", "fila");

-- CreateIndex
CREATE INDEX "liquidaciones_idempresa_estado_idx" ON "liquidaciones"("idempresa", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "liquidaciones_idperiodo_tipo_nro_key" ON "liquidaciones"("idperiodo", "tipo", "nro");

-- CreateIndex
CREATE UNIQUE INDEX "liquidaciones_idliquidacion_idempresa_key" ON "liquidaciones"("idliquidacion", "idempresa");

-- CreateIndex
CREATE INDEX "liquidacion_reaperturas_idliquidacion_idx" ON "liquidacion_reaperturas"("idliquidacion");

-- CreateIndex
CREATE INDEX "liquidacion_legajos_idempresa_idlegajo_idx" ON "liquidacion_legajos"("idempresa", "idlegajo");

-- CreateIndex
CREATE UNIQUE INDEX "liquidacion_legajos_idliquidacion_idlegajo_key" ON "liquidacion_legajos"("idliquidacion", "idlegajo");

-- CreateIndex
CREATE INDEX "liquidacion_items_idliquidacionlegajo_orden_idx" ON "liquidacion_items"("idliquidacionlegajo", "orden");

-- CreateIndex
CREATE INDEX "liquidacion_items_idconcepto_idx" ON "liquidacion_items"("idconcepto");

-- CreateIndex
CREATE UNIQUE INDEX "recibos_idliquidacionlegajo_key" ON "recibos"("idliquidacionlegajo");

-- CreateIndex
CREATE UNIQUE INDEX "recibos_idempresa_numero_key" ON "recibos"("idempresa", "numero");

-- CreateIndex
CREATE INDEX "casos_referencia_idconvenio_idx" ON "casos_referencia"("idconvenio");

-- AddForeignKey
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_idgrupo_fkey" FOREIGN KEY ("idgrupo") REFERENCES "empresas_grupos"("idgrupo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_idcondicioniva_fkey" FOREIGN KEY ("idcondicioniva") REFERENCES "condiciones_iva"("idcondicioniva") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_idpais_fkey" FOREIGN KEY ("idpais") REFERENCES "paises"("idpais") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_idprovincia_fkey" FOREIGN KEY ("idprovincia") REFERENCES "provincias"("idprovincia") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_idlocalidad_fkey" FOREIGN KEY ("idlocalidad") REFERENCES "localidades"("idlocalidad") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establecimientos" ADD CONSTRAINT "establecimientos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establecimientos" ADD CONSTRAINT "establecimientos_idprovincia_fkey" FOREIGN KEY ("idprovincia") REFERENCES "provincias"("idprovincia") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establecimientos" ADD CONSTRAINT "establecimientos_idlocalidad_fkey" FOREIGN KEY ("idlocalidad") REFERENCES "localidades"("idlocalidad") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centros_costo" ADD CONSTRAINT "centros_costo_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_idrol_fkey" FOREIGN KEY ("idrol") REFERENCES "roles"("idrol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_idpermiso_fkey" FOREIGN KEY ("idpermiso") REFERENCES "permisos"("idpermiso") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa" ADD CONSTRAINT "usuario_empresa_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa" ADD CONSTRAINT "usuario_empresa_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa" ADD CONSTRAINT "usuario_empresa_idrol_fkey" FOREIGN KEY ("idrol") REFERENCES "roles"("idrol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_grupo" ADD CONSTRAINT "usuario_grupo_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_grupo" ADD CONSTRAINT "usuario_grupo_idgrupo_fkey" FOREIGN KEY ("idgrupo") REFERENCES "empresas_grupos"("idgrupo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_grupo" ADD CONSTRAINT "usuario_grupo_idrol_fkey" FOREIGN KEY ("idrol") REFERENCES "roles"("idrol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa_permisos" ADD CONSTRAINT "usuario_empresa_permisos_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa_permisos" ADD CONSTRAINT "usuario_empresa_permisos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_empresa_permisos" ADD CONSTRAINT "usuario_empresa_permisos_idpermiso_fkey" FOREIGN KEY ("idpermiso") REFERENCES "permisos"("idpermiso") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permiso_congelado" ADD CONSTRAINT "usuario_permiso_congelado_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permiso_congelado" ADD CONSTRAINT "usuario_permiso_congelado_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permiso_congelado" ADD CONSTRAINT "usuario_permiso_congelado_idgrupo_fkey" FOREIGN KEY ("idgrupo") REFERENCES "empresas_grupos"("idgrupo") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permiso_congelado" ADD CONSTRAINT "usuario_permiso_congelado_idpermiso_fkey" FOREIGN KEY ("idpermiso") REFERENCES "permisos"("idpermiso") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modulos_activos" ADD CONSTRAINT "modulos_activos_idmodulo_fkey" FOREIGN KEY ("idmodulo") REFERENCES "modulos"("idmodulo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modulos_activos" ADD CONSTRAINT "modulos_activos_idgrupo_fkey" FOREIGN KEY ("idgrupo") REFERENCES "empresas_grupos"("idgrupo") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modulos_activos" ADD CONSTRAINT "modulos_activos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_actividad" ADD CONSTRAINT "registro_actividad_idusuario_actor_fkey" FOREIGN KEY ("idusuario_actor") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_actividad" ADD CONSTRAINT "registro_actividad_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provincias" ADD CONSTRAINT "provincias_idpais_fkey" FOREIGN KEY ("idpais") REFERENCES "paises"("idpais") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "localidades" ADD CONSTRAINT "localidades_idprovincia_fkey" FOREIGN KEY ("idprovincia") REFERENCES "provincias"("idprovincia") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenios" ADD CONSTRAINT "convenios_idsindicato_fkey" FOREIGN KEY ("idsindicato") REFERENCES "sindicatos"("idsindicato") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_categorias" ADD CONSTRAINT "convenio_categorias_idconvenio_fkey" FOREIGN KEY ("idconvenio") REFERENCES "convenios"("idconvenio") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_escalas" ADD CONSTRAINT "convenio_escalas_idcategoria_fkey" FOREIGN KEY ("idcategoria") REFERENCES "convenio_categorias"("idcategoria") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_escala_valores" ADD CONSTRAINT "convenio_escala_valores_idescala_fkey" FOREIGN KEY ("idescala") REFERENCES "convenio_escalas"("idescala") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conceptos" ADD CONSTRAINT "conceptos_idconvenio_fkey" FOREIGN KEY ("idconvenio") REFERENCES "convenios"("idconvenio") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conceptos" ADD CONSTRAINT "conceptos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_versiones" ADD CONSTRAINT "concepto_versiones_idconcepto_fkey" FOREIGN KEY ("idconcepto") REFERENCES "conceptos"("idconcepto") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_version_bases" ADD CONSTRAINT "concepto_version_bases_idconceptoversion_fkey" FOREIGN KEY ("idconceptoversion") REFERENCES "concepto_versiones"("idconceptoversion") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_version_bases" ADD CONSTRAINT "concepto_version_bases_idbase_fkey" FOREIGN KEY ("idbase") REFERENCES "bases_imponibles"("idbase") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_version_dependencias" ADD CONSTRAINT "concepto_version_dependencias_idconceptoversion_fkey" FOREIGN KEY ("idconceptoversion") REFERENCES "concepto_versiones"("idconceptoversion") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_version_dependencias" ADD CONSTRAINT "concepto_version_dependencias_idconceptodepende_fkey" FOREIGN KEY ("idconceptodepende") REFERENCES "conceptos"("idconcepto") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_conceptos" ADD CONSTRAINT "convenio_conceptos_idconvenio_fkey" FOREIGN KEY ("idconvenio") REFERENCES "convenios"("idconvenio") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_conceptos" ADD CONSTRAINT "convenio_conceptos_idconcepto_fkey" FOREIGN KEY ("idconcepto") REFERENCES "conceptos"("idconcepto") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenio_concepto_parametros" ADD CONSTRAINT "convenio_concepto_parametros_idconvenioconcepto_fkey" FOREIGN KEY ("idconvenioconcepto") REFERENCES "convenio_conceptos"("idconvenioconcepto") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresa_conceptos" ADD CONSTRAINT "empresa_conceptos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresa_conceptos" ADD CONSTRAINT "empresa_conceptos_idconcepto_fkey" FOREIGN KEY ("idconcepto") REFERENCES "conceptos"("idconcepto") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresa_concepto_parametros" ADD CONSTRAINT "empresa_concepto_parametros_idempresaconcepto_fkey" FOREIGN KEY ("idempresaconcepto") REFERENCES "empresa_conceptos"("idempresaconcepto") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipos_novedad" ADD CONSTRAINT "tipos_novedad_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipos_novedad" ADD CONSTRAINT "tipos_novedad_idconcepto_fkey" FOREIGN KEY ("idconcepto") REFERENCES "conceptos"("idconcepto") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idestadocivil_fkey" FOREIGN KEY ("idestadocivil") REFERENCES "estados_civiles"("idestadocivil") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idnacionalidad_fkey" FOREIGN KEY ("idnacionalidad") REFERENCES "paises"("idpais") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idpais_fkey" FOREIGN KEY ("idpais") REFERENCES "paises"("idpais") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idprovincia_fkey" FOREIGN KEY ("idprovincia") REFERENCES "provincias"("idprovincia") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personas" ADD CONSTRAINT "personas_idlocalidad_fkey" FOREIGN KEY ("idlocalidad") REFERENCES "localidades"("idlocalidad") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajos" ADD CONSTRAINT "legajos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajos" ADD CONSTRAINT "legajos_idpersona_idempresa_fkey" FOREIGN KEY ("idpersona", "idempresa") REFERENCES "personas"("idpersona", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajos" ADD CONSTRAINT "legajos_idmotivoegreso_fkey" FOREIGN KEY ("idmotivoegreso") REFERENCES "motivos_egreso"("idmotivoegreso") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puestos" ADD CONSTRAINT "puestos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idlegajo_idempresa_fkey" FOREIGN KEY ("idlegajo", "idempresa") REFERENCES "legajos"("idlegajo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idconvenio_fkey" FOREIGN KEY ("idconvenio") REFERENCES "convenios"("idconvenio") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idcategoria_fkey" FOREIGN KEY ("idcategoria") REFERENCES "convenio_categorias"("idcategoria") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idpuesto_fkey" FOREIGN KEY ("idpuesto") REFERENCES "puestos"("idpuesto") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idestablecimiento_fkey" FOREIGN KEY ("idestablecimiento") REFERENCES "establecimientos"("idestablecimiento") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idcentrocosto_fkey" FOREIGN KEY ("idcentrocosto") REFERENCES "centros_costo"("idcentrocosto") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idobrasocial_fkey" FOREIGN KEY ("idobrasocial") REFERENCES "obras_sociales"("idobrasocial") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_condiciones" ADD CONSTRAINT "legajo_condiciones_idsindicato_fkey" FOREIGN KEY ("idsindicato") REFERENCES "sindicatos"("idsindicato") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_familiares" ADD CONSTRAINT "legajo_familiares_idlegajo_fkey" FOREIGN KEY ("idlegajo") REFERENCES "legajos"("idlegajo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_cuentas_bancarias" ADD CONSTRAINT "legajo_cuentas_bancarias_idlegajo_fkey" FOREIGN KEY ("idlegajo") REFERENCES "legajos"("idlegajo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_cuentas_bancarias" ADD CONSTRAINT "legajo_cuentas_bancarias_idbanco_fkey" FOREIGN KEY ("idbanco") REFERENCES "bancos"("idbanco") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_documentos" ADD CONSTRAINT "legajo_documentos_idlegajo_fkey" FOREIGN KEY ("idlegajo") REFERENCES "legajos"("idlegajo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legajo_documentos" ADD CONSTRAINT "legajo_documentos_idusuario_sube_fkey" FOREIGN KEY ("idusuario_sube") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periodos" ADD CONSTRAINT "periodos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periodos" ADD CONSTRAINT "periodos_idusuario_cierra_fkey" FOREIGN KEY ("idusuario_cierra") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periodo_reaperturas" ADD CONSTRAINT "periodo_reaperturas_idperiodo_fkey" FOREIGN KEY ("idperiodo") REFERENCES "periodos"("idperiodo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periodo_reaperturas" ADD CONSTRAINT "periodo_reaperturas_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idperiodo_idempresa_fkey" FOREIGN KEY ("idperiodo", "idempresa") REFERENCES "periodos"("idperiodo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idlegajo_idempresa_fkey" FOREIGN KEY ("idlegajo", "idempresa") REFERENCES "legajos"("idlegajo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idtiponovedad_fkey" FOREIGN KEY ("idtiponovedad") REFERENCES "tipos_novedad"("idtiponovedad") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idimportacion_fkey" FOREIGN KEY ("idimportacion") REFERENCES "importaciones"("idimportacion") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idusuario_carga_fkey" FOREIGN KEY ("idusuario_carga") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedades" ADD CONSTRAINT "novedades_idusuario_aprueba_fkey" FOREIGN KEY ("idusuario_aprueba") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importacion_mapeos" ADD CONSTRAINT "importacion_mapeos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_idperiodo_idempresa_fkey" FOREIGN KEY ("idperiodo", "idempresa") REFERENCES "periodos"("idperiodo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_idimportacionmapeo_fkey" FOREIGN KEY ("idimportacionmapeo") REFERENCES "importacion_mapeos"("idimportacionmapeo") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importacion_errores" ADD CONSTRAINT "importacion_errores_idimportacion_fkey" FOREIGN KEY ("idimportacion") REFERENCES "importaciones"("idimportacion") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_idperiodo_idempresa_fkey" FOREIGN KEY ("idperiodo", "idempresa") REFERENCES "periodos"("idperiodo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_idliquidacion_origen_fkey" FOREIGN KEY ("idliquidacion_origen") REFERENCES "liquidaciones"("idliquidacion") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_idusuario_crea_fkey" FOREIGN KEY ("idusuario_crea") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_idusuario_cierra_fkey" FOREIGN KEY ("idusuario_cierra") REFERENCES "usuarios"("idusuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_reaperturas" ADD CONSTRAINT "liquidacion_reaperturas_idliquidacion_fkey" FOREIGN KEY ("idliquidacion") REFERENCES "liquidaciones"("idliquidacion") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_reaperturas" ADD CONSTRAINT "liquidacion_reaperturas_idusuario_fkey" FOREIGN KEY ("idusuario") REFERENCES "usuarios"("idusuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_legajos" ADD CONSTRAINT "liquidacion_legajos_idliquidacion_idempresa_fkey" FOREIGN KEY ("idliquidacion", "idempresa") REFERENCES "liquidaciones"("idliquidacion", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_legajos" ADD CONSTRAINT "liquidacion_legajos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_legajos" ADD CONSTRAINT "liquidacion_legajos_idlegajo_idempresa_fkey" FOREIGN KEY ("idlegajo", "idempresa") REFERENCES "legajos"("idlegajo", "idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_items" ADD CONSTRAINT "liquidacion_items_idliquidacionlegajo_fkey" FOREIGN KEY ("idliquidacionlegajo") REFERENCES "liquidacion_legajos"("idliquidacionlegajo") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_items" ADD CONSTRAINT "liquidacion_items_idconcepto_fkey" FOREIGN KEY ("idconcepto") REFERENCES "conceptos"("idconcepto") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_items" ADD CONSTRAINT "liquidacion_items_idconceptoversion_fkey" FOREIGN KEY ("idconceptoversion") REFERENCES "concepto_versiones"("idconceptoversion") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_bases" ADD CONSTRAINT "liquidacion_bases_idliquidacionlegajo_fkey" FOREIGN KEY ("idliquidacionlegajo") REFERENCES "liquidacion_legajos"("idliquidacionlegajo") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidacion_bases" ADD CONSTRAINT "liquidacion_bases_idbase_fkey" FOREIGN KEY ("idbase") REFERENCES "bases_imponibles"("idbase") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recibos" ADD CONSTRAINT "recibos_idliquidacionlegajo_fkey" FOREIGN KEY ("idliquidacionlegajo") REFERENCES "liquidacion_legajos"("idliquidacionlegajo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recibos" ADD CONSTRAINT "recibos_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "casos_referencia" ADD CONSTRAINT "casos_referencia_idconvenio_fkey" FOREIGN KEY ("idconvenio") REFERENCES "convenios"("idconvenio") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "casos_referencia" ADD CONSTRAINT "casos_referencia_idempresa_fkey" FOREIGN KEY ("idempresa") REFERENCES "empresas"("idempresa") ON DELETE SET NULL ON UPDATE CASCADE;

