# VETRIA: frontend

React 19 + Vite + TypeScript + Tailwind v4 + shadcn sobre Radix + react-router, en `frontend/`. Se trabaja solo en local.

## Levantarlo

```bash
cd backend && npm run dev      # API en http://localhost:3000
cd frontend && npm install && npm run dev   # app en http://localhost:5173
```

- El puerto 5173 es fijo (`strictPort`): es el origen que el backend acepta en CORS.
- La API se busca en el mismo host de la página, puerto 3000. Para apuntar a otra: `VITE_API_URL` (ver `frontend/.env.example`). Entrar por `localhost` o por la IP, pero frontend y backend por el mismo host: las cookies de sesión lo necesitan.
- Usuarios demo: `npm run accesos:local` en `backend/` (la contraseña queda en `backend/.env.demo`).
- Antes de commitear: `npm run build` (hace `tsc -b` y `vite build`) y `npm run lint`.

## Estructura

```
frontend/src/
  app/pantallas.ts      registro único de rutas y menú
  app/useAcceso.ts      quién puede entrar (lo usan el menú y las rutas)
  contexts/AuthContext  sesión, empresa activa, permisos y módulos
  components/ui/        piezas compartidas
  components/layout/    menú lateral, barra superior, contenedor
  features/<modulo>/    una carpeta por módulo: api.ts + pantallas + modales
  lib/                  api, useCarga, formatos
```

## Agregar una pantalla

Ya están hechas Legajos (con detalle), Novedades, Importación, Liquidaciones (con detalle y trazabilidad), Reportes, Convenios (con detalle), Parámetros legales y Conceptos (con detalle).

1. `features/<modulo>/api.ts`: tipos y funciones de la API.
2. `features/<modulo>/<Modulo>Page.tsx` con **export default**.
3. En `app/pantallas.ts`, importarlo con `React.lazy` y ponerlo como `componente` de su entrada. Para una pantalla nueva, agregar la entrada completa: `ruta`, `titulo`, `descripcion`, `icono`, `grupo`, `permiso`, `modulos` (todos) o `algunModulo`, `soloSuperadmin`.

El permiso y los módulos tienen que coincidir con lo que exige la ruta del backend. El menú, la protección de la ruta, las tarjetas de Inicio, el título y los mensajes de "sin permiso" salen solos de esa entrada.

Una ruta de detalle (`/legajos/:id`) es otra entrada del registro con `oculta: true`: tiene ruta, título y control de acceso, pero no aparece en el menú ni en Inicio. El `Layout` toma el título con `matchPath`.

### Esqueleto

```tsx
export default function LegajosPage() {
  const { puede } = useAuth();
  const carga = useCarga(listarLegajos);
  const [abierto, setAbierto] = React.useState(false);

  return (
    <EstadoCarga carga={carga}>
      {(legajos) => (
        <>
          {puede("legajos.crear") && (
            <AccionPagina>
              <Button onClick={() => setAbierto(true)}>Nuevo legajo</Button>
            </AccionPagina>
          )}
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">{/* ... */}</table>
          </div>
          {abierto && <LegajoModal onCerrar={() => setAbierto(false)} onGuardado={carga.recargar} />}
        </>
      )}
    </EstadoCarga>
  );
}
```

El título y la bajada los dibuja el `Layout`: la pantalla no repite el `<h1>`.

## Componentes a usar

| Para | Usar |
|------|------|
| Cargando / error / sin permiso | `useCarga` + `<EstadoCarga>` |
| Botón principal de la pantalla | `<AccionPagina>` |
| Alta y edición | `<FormModal>` + `<Campo>` + `Input` / `Selector` / `Checkbox` / `Switch` |
| Confirmar bajas y acciones sensibles | `<ConfirmarModal>` |
| Listados | `table.tabla-lista`, `ThAcciones`, `CeldaAcciones`, `AccionFila`, `FilaVacia` |
| Filas que abren un detalle | `FilaNavegable` + `CeldaPrincipal` |
| Estados | `<EstadoBadge tono="ok \| aviso \| mal \| info \| neutro">` |
| Mensajes | `<Aviso>` |
| Pestañas | `tabs` |
| Pie de listado paginado | `<Paginacion>` |
| Fechas, CUIT, importes y cantidades | `lib/format.ts` |

- Importes y cantidades son `string` de punta a punta, nunca `float`: `formatearImporte` / `formatearDecimal` para mostrar y `normalizarDecimal` para lo que se tipea ("1.234,50" → "1234.50").
- Las fechas `DATE` llegan como medianoche UTC: no pasarlas por `Date` local. Para un `<input type="date">`, `fechaParaInput` y `hoyParaInput`.
- El CBU completo vive solo en el estado local del modal que lo muestra (cada consulta queda auditada).
- `FormModal` y `ConfirmarModal` se montan al abrirse (`{abierto && <... />}`), muestran el error del backend y se cierran solos si la acción no falla.
- `Selector` usa valores `string` y Radix no admite `""`: para "todos" usar `"todos"`.
- En celular, esconder columnas secundarias (`max-sm:hidden`) y, si el dato importa, repetirlo bajo el nombre.
- Colores y tamaños: los tokens de `index.css`, sin hexadecimales sueltos. Textos en español rioplatense (voseo).

## Liquidaciones y reportes

`features/liquidaciones/` (reportes en `reportes/`). Rutas: `/liquidaciones` (listado y alta), `/liquidaciones/:id` (cabecera, totales, pasos, calcular, cerrar, reabrir, anular, legajos y comparación), `/liquidaciones/:id/legajos/:idll` (trazabilidad: por ítem, fórmula, entradas, bases e importe sin redondear, agrupado en remunerativo, no remunerativo, descuentos, contribuciones) y `/reportes?liquidacion=ID`.

- Solo `ORDINARIA` se puede crear; los otros tipos salen deshabilitados con el motivo (`TIPOS_IMPLEMENTADOS` en `api.ts`).
- Orden que guía la pantalla: novedades aprobadas → calcular → revisar → cerrar el período → cerrar la liquidación. Los 409 del backend se muestran tal cual; el de "los datos cambiaron" ofrece "Volver a calcular".
- El cierre pide tildar que es irreversible salvo reapertura y, si hay legajos con error, omitirlos. Reabrir y anular exigen motivo (5+ caracteres).
- Descargas (recibo, lote, Excel): `descargarArchivo` de `api.ts` baja un Blob con las cookies y lo entrega sin guardarlo; el backend manda `no-store` y el service worker no tiene `fetch`. La pantalla avisa que cada lectura queda auditada.
- Cuenta la comparación con umbral configurable (puntos porcentuales).

## Soporte y modalidades de venta

Backend en `docs/soporte.md`. Lo que hace el frontend:

- **Modalidad** (`TERCERIZADA` / `AUTOGESTION`): `<ModalidadBadge>` junto a la empresa activa en la barra superior, en el selector de empresa y en el listado de Empresas. Es informativa: ningún permiso sale de ella. Textos y ayudas en `MODALIDADES` (`types/api.ts`).
- **Empresas** (`/empresas`): la pantalla la ven el superadmin y quien tenga `empresas.crear` o `empresas.editar` **en alguna cuenta (grupo)**. Esos permisos salen de `usuario.grupos[].permisos` de `/auth/me` (`puedeEnGrupo(clave, idgrupo)` y `gruposCon(clave)` de `useAuth`), nunca de los permisos de la empresa activa. En el registro eso es `algunPermisoGrupo`. «Nueva empresa» y «Editar» dependen de eso; módulos, suspender y dar de baja son solo del superadmin. Quien no es superadmin elige solo entre sus cuentas (`/grupos` es del superadmin). El 403 y el 404 de alta y edición se explican con `explicarErrorEmpresa`.
- **Usuarios**: cada fila trae `origen` (`empresa` | `grupo`) y `nmgrupo`. Los de origen `grupo` se muestran como «Por la cuenta» y sin acciones (el backend responde 404 si se intenta editarlos o quitarlos desde la empresa).
- **Auditoría**: el botón «Accesos de soporte» filtra `?accion=ACCESO_SOPORTE` y muestra quién entró, su email, fecha e IP. Lo ve quien tenga `auditoria.ver` (el administrador de la empresa; el rol «Soporte de liquidación» no).
- **Soporte de liquidación** (solo lectura): las pantallas ya ocultan lo que exige un permiso que el rol no tiene (escritura, exportar, recibos, CBU en claro). Si se agrega un botón de escritura, atarlo a su permiso con `puede()`.

## Convenios, parámetros y conceptos

API en `docs/convenios-api.md`; lenguaje de fórmulas en `docs/motor.md`. Código en `features/convenios/`, `features/parametros/` y `features/conceptos/`. Rutas: `/convenios`, `/convenios/:id`, `/parametros`, `/conceptos`, `/conceptos/:id`.

- **Quién edita**: lo global (convenios, categorías, escalas, parámetros, conceptos `SISTEMA` y `CONVENIO`) solo con `usuario.esSuperadmin`; el resto lo ve en lectura. Un concepto `EMPRESA` lo edita quien tenga `conceptos.editar` / `.eliminar` / `.crear` (el superadmin, todos). Los botones se ocultan; el backend responde 403 igual.
- **Vigencias** (`features/convenios/vigencias.ts` y `vigencia.tsx`): los tramos se muestran con su rango y una marca «Rige hoy / Futura / Anterior». Convenios y Parámetros tienen una fecha «¿qué rige al…?». El alta es siempre un tramo nuevo (el anterior se cierra solo el día previo, y el formulario copia los valores del último para cambiar solo lo necesario); «corregir» no cambia el inicio. Los 409 por superposición del backend se muestran tal cual en el modal.
- **Valores** (`features/convenios/valores.ts`): string de punta a punta. Los porcentajes se escriben y se leen como porcentaje (11) y viajan como fracción (`"0.11"`) con aritmética de texto, sin `float`.
- **Conceptos**: listado por tipo (pestañas con contador) y alcance; detalle con versiones, convenios y sobrescrituras de la empresa (estas dos, solo lectura). El editor de versión (`VersionModal`) valida solo con `POST /conceptos/validar-formula` (800 ms después de escribir), muestra errores por campo y avisos, y tiene un panel de ayuda (`AyudaFormulas`, desde `GET /conceptos/ayuda-formulas`) que inserta funciones, variables, bases y conceptos donde está el cursor. Las dependencias de la versión no se editan: se conservan al corregir.
- **Ciclos**: el backend no los detecta al guardar (se guarda `c9901 → c9902 → c9901` sin error). `conceptos/ciclos.ts` lo detecta en el navegador con las fórmulas vigentes de `GET /conceptos` y avisa, sin bloquear. No mira bases (`base.X`) ni versiones futuras.

## Marca y paleta

Originales en `docs/marca/` (isotipo y logo horizontal "VETRIA HR & PAYROLL"). Los tokens están en `frontend/src/index.css`; usar el token, no el hexadecimal. No hay modo oscuro.

| Token | Valor | Uso |
|-------|-------|-----|
| `brand-navy` | `#0b1d32` | menú lateral, títulos, panel del login, `theme-color` |
| `brand-primary`, `action` | `#04736d` | botones, enlaces, foco, pestaña activa (5,7:1 con blanco) |
| `brand-hover`, `action-hover` | `#035a55` | hover del primario |
| `brand-tint`, `chip-bg` | `#e9f6f4` | fondos suaves |
| `brand-green` | `#06ad99` | verde del isotipo: decorativo o sobre azul marino, nunca texto sobre blanco |
| `brand-light` | `#0ab5fd` | azul de acento (franja activa del menú): misma restricción |
| `brand-blue` | `#057ae3` | azul del isotipo |
| `info` / `info-bg` | `#045aa8` / `#e5f3fe` | avisos informativos |
| texto secundario | `#4b5563` | el gris de "HR & PAYROLL" |

Colores de los píxeles del isotipo: verdes `#06AD99` `#049586` `#04736D`; azules `#0AB5FD` `#0495F2` `#057AE3`.

En `frontend/public/`: `isotipo.png` (transparente; componente `<Isotipo>`), `logo-horizontal.png` (transparente, solo sobre fondo claro), `favicon.png` e íconos PWA sobre blanco. Sobre azul marino el nombre va como texto blanco junto al isotipo. Los recibos PDF no usan estos recursos todavía.

## Llamar a la API

Siempre con `api` de `lib/api.ts`, nunca `fetch` directo. Ya resuelve cookies, CSRF, `X-Empresa-Id`, refresh ante 401 y el aviso de sesión vencida.

```ts
export const listarLegajos = () => api.get<Legajo[]>("/legajos");
export const crearLegajo = (datos: NuevoLegajo) => api.post<Legajo>("/legajos", datos);

await api.upload("/importaciones", formData);          // archivos
const blob = await api.descargar(`/liquidaciones/${id}/recibos.pdf`); // PDF, Excel
await api.get("/empresas", { empresaId: null });       // sin X-Empresa-Id
```

- Los errores llegan como `ApiError` (`status`, `detalles`); para mostrarlos, `mensajeDeError(err)`.
- Los ids `BigInt` llegan como **string**; los `Int`, como número. Los decimales de reglas, como string.
- Los cuerpos del backend son estrictos: no mandar campos de más.
- Al cambiar de empresa el `Layout` vuelve a montar la pantalla; no hace falta ponerla en las `deps` de `useCarga`.

## Permisos y módulos

- `puede("clave")`: permiso en la empresa activa. El superadmin tiene todos.
- `tieneModulo("CODIGO")`: vale también para el superadmin.
- `usuario.esSuperadmin`: usarlo (y no el permiso) para escribir datos globales como convenios, parámetros y conceptos de sistema; ver `convenios-api.md`.
- Ocultar un botón es comodidad: quien valida es el backend.
- Tras cambiar roles, empresas o módulos que afecten al usuario actual, llamar a `recargarSesion()`.

## PWA

`public/manifest.webmanifest`, íconos en `public/` y `public/sw.js`. El service worker existe solo para que la app se pueda instalar: **no tiene handler de `fetch` ni caché**, a propósito (datos de sueldos y despliegues sin versiones viejas pegadas). No agregarlos sin decidirlo.

## Pendientes del backend

Cosas que el frontend esquiva hoy:

1. `GET /usuarios` no devuelve `telefono`, y `PUT /usuarios/:id` lo borra si no se manda. El formulario de edición lo advierte.
2. No hay forma de borrar una activación de módulo: una empresa con definición propia no puede volver a "heredar del grupo".
3. `GET /roles` y `GET /permisos` exigen `roles.ver`: quien tiene `usuarios.crear/editar` sin ese permiso no puede asignar roles.
4. `GET /usuarios` lista solo a quienes tienen rol en la empresa: quienes entran por su grupo (por ejemplo `admin.estudio`) no aparecen.
5. Lentitud contra la base en la nube: `/auth/me` tardó entre 10 y 18 s (medido el 8/12/2026, recién restaurada) y los listados entre 3 y 8 s.
6. Los datos de `cargar-demo.ts` no sirven para probar dos cosas: el mapeo "Planilla mensual Norte (DEMO)" tiene un formato que no pasa `mapeoSchema` (la pantalla pide editarlo) y las cuentas bancarias traen un cifrado ficticio, así que "ver CBU" responde 500.
7. `GET /catalogos/globales` devuelve solo los tipos de novedad de sistema (`idempresa` nulo): los propios de una empresa no aparecen. Además exige `catalogos.ver`, `legajos.ver` o `legajos.crear`: un rol con solo novedades o importaciones no obtiene los tipos.
8. Quien tiene `legajos.editar` sin `legajos.ver_remuneracion` y crea una condición nueva pierde la remuneración anterior. La pantalla solo lo advierte.
9. No hay catálogo de nacionalidades ni localidades: el formulario conserva los valores que ya existan.
10. `GET /importaciones/:id` no devuelve `novedadesAImportar`: el número se ve solo recién subida la planilla.
11. Las liquidaciones no devuelven cuántas novedades quedaron sin aprobar: el frontend lo calcula con `GET /periodos` (necesita permiso de períodos).
12. Los ciclos entre conceptos no se detectan al guardar (ver arriba): el frontend solo avisa.
13. No hay pantalla para sobrescrituras de la empresa ni para los conceptos de un convenio (alta de `param.*`): se ven en lectura, pero se cargan solo por API.
