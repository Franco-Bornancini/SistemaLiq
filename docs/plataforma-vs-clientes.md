# VETRIA es la plataforma, no un cliente

**Vetria es el sistema.** Las **empresas cliente** son las que lo contratan y lo usan. Esta nota explica cómo el sistema mantiene separadas las dos cosas y qué se hizo cuando una empresa llamada «vetria» aparecía como si fuera un cliente.

## Qué pasaba

En la base existía una empresa cargada con el nombre «vetria» (grupo «test», modalidad autogestión), creada para probar. El sistema la trataba como a cualquier cliente:

- chip «vetria · Autogestión» en la barra superior, aun estando en pantallas de administración;
- aviso «Modo soporte: solo lectura. vetria no está en tu cartera…» sobre la pantalla de Inicio;
- tarjeta de empresa «vetria / test» en el panel de cartera y su peso en las métricas del tablero;
- rol mostrado como «Equipo de Vetria · Equipo de Vetria (con catálogo)» (el prefijo se repetía).

## Cómo quedó

**Backend** (`backend/src/services/plataforma.ts`, un solo lugar que decide qué es «interna»):

- `esEmpresaInterna()`: una empresa es interna si su nombre es «Vetria» (sin importar mayúsculas ni tildes) o si su id figura en la variable de entorno `EMPRESAS_INTERNAS_IDS` (por ejemplo `EMPRESAS_INTERNAS_IDS=7,9` para otras empresas de prueba). No hace falta tocar la base.
- `GET /cartera` y `GET /tablero` **no incluyen** empresas internas: no aparecen como tarjeta ni suman a ninguna métrica.
- `GET /empresas` y `/auth/me` agregan `interna: true|false` a cada empresa, para que el frontend la separe. Las empresas internas siguen siendo accesibles (se pueden operar para probar).

**Frontend**:

- `app/menu.ts`: cada pantalla es de un ámbito: **plataforma** (Inicio del equipo, Empresas, Grupos, Equipo), **catálogo** (convenios, conceptos, parámetros, catálogos) o **empresa** (legajos, novedades, liquidaciones, usuarios…). De ahí salen el menú del equipo, la línea de contexto bajo el título y el aviso de solo lectura.
- **Barra superior del equipo**: botón «Plataforma Vetria» (resaltado cuando se está en la plataforma) › selector «Operando: empresa». Las empresas cliente y las internas se listan en grupos separados, con modalidad y si están «en tu cartera». Elegir una empresa desde una pantalla de la plataforma lleva a «Empresa que operás».
- **Menú del equipo**: secciones «Plataforma Vetria», «Catálogo general», «Empresa que operás» (con el nombre de la empresa) y «Administración de la empresa». Las personas de una empresa cliente ven el menú de siempre.
- **Aviso de solo lectura**: «Solo podés mirar esta empresa», únicamente en pantallas de empresa y cuando de verdad corresponde (autogestión o fuera de cartera). Nunca en pantallas de la plataforma.
- **Rol legible**: `lib/roles.ts`. «Equipo de Vetria (con catálogo)» se muestra «Equipo de Vetria · con catálogo»; el superadmin, «Superadmin de Vetria».
- **Módulos**: `app/modulos.ts` explica cada módulo (para qué sirve, quién lo usa, cómo se usa) y se ve en «Grupos y módulos». La ayuda de cada pantalla suma «Quién la usa». El manual (`docs/manual`) tiene la sección 1.0 y la tabla de módulos.

## Migración preparada (no aplicada)

Para dejar de depender del nombre, se puede agregar una columna. **No se aplicó** (la base es compartida); cuando se decida, correr en la base:

```sql
ALTER TABLE empresas ADD COLUMN es_interna boolean NOT NULL DEFAULT false;
UPDATE empresas SET es_interna = true WHERE lower(nmempresa) = 'vetria' AND deleted_at IS NULL;
```

Y en `schema.prisma` (modelo `Empresa`): `esInterna Boolean @default(false) @map("es_interna")`, luego `npx prisma generate`. El único cambio de código es `esEmpresaInterna()` en `backend/src/services/plataforma.ts`: pasar a `return e.esInterna === true || …`.
