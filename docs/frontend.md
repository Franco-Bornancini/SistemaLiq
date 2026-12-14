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

Ya están hechas Inicio (cartera), Equipo, Empresas y Grupos, Legajos (con detalle), Novedades, Importación, Liquidaciones (con detalle y trazabilidad), Reportes, Convenios (con detalle), Parámetros legales y Conceptos (con detalle).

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

## Dos ramas de acceso, cartera y modalidades

Diseño y backend en `docs/modelo-dos-ramas.md` (reemplaza a `docs/soporte.md` §2 y §3). No existe un usuario «soporte»: lo que hace el equipo de Vetria depende de la modalidad de la empresa (tercerizada: opera; autogestión: solo mira). Ya no se habla de los roles «Soporte de liquidación» ni «Administrador de cuenta» ni de la acción `ACCESO_SOPORTE`.

- **Sesión** (`GET /auth/me`, `AuthContext`): cada empresa trae `acceso` (`membresia` o `equipo`), `soloLectura`, y `permisos` y `modulos` ya efectivos; `usuario.equipo` (`PerfilEquipo`: rol, `puedeGestionarEmpresas`, `puedeGestionarGrupos`, `modulos`, `cartera`) solo existe para miembros del equipo (null para el superadmin y para el resto). `useAuth()` suma `esEquipo` (superadmin o miembro) y `soloLectura` (de la empresa activa; el superadmin nunca).
- **Selector y barra superior**: cada empresa muestra modalidad y cómo se entra («Miembro», «Equipo de Vetria» o «Superadmin»); la insignia de modalidad sigue junto a la empresa activa. Con `soloLectura` el Layout muestra «Modo soporte: solo lectura» arriba de la pantalla. `puede()` además descarta cualquier clave que no sea de lectura (`.ver` y `legajos.ver_remuneracion`) en solo lectura, por si el backend mandara alguna: los botones de escritura siguen atados a su permiso con `puede()`, así que se ocultan solos.
- **Inicio** (`/`): para el equipo y el superadmin es el **panel de cartera** (`features/cartera/`, `GET /cartera`, sin empresa activa): una tarjeta por empresa con modalidad, módulos, usuarios activos, último ingreso, último período liquidado, liquidaciones abiertas y con error y novedades sin aprobar. Solo agregados; un `null` se muestra como «—» (el miembro no tiene el módulo que lo respalda). Se filtra por modalidad y grupo (en el navegador) y «Entrar a la empresa» fija la empresa activa y va a `/empresa` (los accesos de esa empresa, antes el Inicio). Para el resto de los usuarios `/` sigue siendo los accesos de su empresa.
- **Equipo de Vetria** (`/equipo`, solo superadmin, `features/equipo/`): `GET/POST /equipo`, `PUT/DELETE /equipo/:idusuario`. El alta crea la cuenta; editar **reemplaza** módulos, cartera (grupos y empresas sueltas; un grupo cubre sus empresas, también las futuras) y los dos permisos de altas. No se manda `idrol`: el backend usa el rol «Equipo de Vetria» (id 7).
- **Alta de empresa** (`/empresas`): la ven el superadmin, quien tenga `empresas.crear` o `empresas.editar` en alguna cuenta y el miembro del equipo con `puedeGestionarEmpresas` (solo en los grupos de su cartera: `gruposCon` / `puedeEnGrupo` de `useAuth` ya lo resuelven). El formulario elige grupo, modalidad y **módulos** (o «usar los del grupo»); un miembro del equipo solo puede marcar los suyos. «Revisar alta» llama a `POST /empresas/resumen` y muestra qué se crea (empresa, roles que se copian, módulos activos y los que se apagan, avisos) antes de `POST /empresas`; «Volver» regresa al formulario. `FormModal` admite pasos: si `onGuardar` devuelve `false` no se cierra, y `onVolver` agrega «Volver». Los 400/403 por módulos se explican con `explicarErrorEmpresa`. Módulos, suspender y baja siguen siendo del superadmin.
- **Grupos** (`/grupos`): el superadmin y el miembro con `puedeGestionarGrupos` crean y editan; el botón de módulos del grupo es solo del superadmin. El backend no tiene resumen previo para grupos, así que el alta de grupo no tiene paso de confirmación.
- **Roles de la empresa** (`/roles`, `/usuarios`): un rol solo lleva permisos de módulos habilitados (el backend responde 400). `modulosDePermiso` (`features/roles/api.ts`) es el mapa permiso → módulo (`liquidaciones.*` y `recibos.*` → LIQUIDACION; `importaciones.*` → IMPORTACION; `reportes.*` → REPORTES; `novedades.*` → PRESENTISMO o IMPORTACION; `periodos.*` → PRESENTISMO, IMPORTACION o LIQUIDACION; `portal.*` → PORTAL). Los permisos de un módulo apagado se muestran deshabilitados con el motivo (se pueden quitar, no agregar) y se avisa si un rol ya los lleva. Si cambia el mapa en el backend, actualizarlo en los dos lados. El rol plantilla «Colaborador» (portal, sin pantallas todavía) aparece en la lista y en el selector de usuarios con esa aclaración.
- **Modalidad** (`TERCERIZADA` / `AUTOGESTION`): `<ModalidadBadge>` en la barra, el selector y el listado de Empresas. Es informativa: ningún permiso sale de ella en el frontend. Textos en `MODALIDADES` (`types/api.ts`).
- **Usuarios**: cada fila trae `origen` (`empresa` | `grupo`) y `nmgrupo`. Los de origen `grupo` se muestran como «Por la cuenta» y sin acciones (el backend responde 404 si se intenta editarlos o quitarlos desde la empresa).
- **Auditoría**: el botón «Accesos del equipo de Vetria» filtra `?accion=ACCESO_EQUIPO` y muestra quién entró, su email, fecha, IP y `cambios.modalidad` / `cambios.via` (`superadmin` o `cartera`). Lo ve quien tenga `auditoria.ver` en la empresa (el equipo no lo tiene en autogestión).
- **Acceso por pantalla** (`app/pantallas.ts`): además de `permiso`, `modulos`, `soloSuperadmin` y `algunPermisoGrupo`, hay `soloEquipo` (superadmin o miembro del equipo) y `gestionaGrupos` (superadmin o `puedeGestionarGrupos`).

## Convenios, parámetros y conceptos

API en `docs/convenios-api.md`; lenguaje de fórmulas en `docs/motor.md`. Código en `features/convenios/`, `features/parametros/` y `features/conceptos/`. Rutas: `/convenios`, `/convenios/:id`, `/parametros`, `/conceptos`, `/conceptos/:id`.

- **Quién edita**: lo global (convenios, categorías, escalas, parámetros, conceptos `SISTEMA` y `CONVENIO`) solo con `usuario.esSuperadmin`; el resto lo ve en lectura. Un concepto `EMPRESA` lo edita quien tenga `conceptos.editar` / `.eliminar` / `.crear` (el superadmin, todos). Los botones se ocultan; el backend responde 403 igual.
- **Vigencias** (`features/convenios/vigencias.ts` y `vigencia.tsx`): los tramos se muestran con su rango y una marca «Rige hoy / Futura / Anterior». Convenios y Parámetros tienen una fecha «¿qué rige al…?». El alta es siempre un tramo nuevo (el anterior se cierra solo el día previo, y el formulario copia los valores del último para cambiar solo lo necesario); «corregir» no cambia el inicio. Los 409 por superposición del backend se muestran tal cual en el modal.
- **Valores** (`features/convenios/valores.ts`): string de punta a punta. Los porcentajes se escriben y se leen como porcentaje (11) y viajan como fracción (`"0.11"`) con aritmética de texto, sin `float`.
- **Conceptos**: listado por tipo (pestañas con contador) y alcance; detalle con versiones, convenios (lectura) y personalizaciones de la empresa (sobrescrituras: alta, corrección y baja por tramo con `conceptos.editar`, que en solo lectura desaparece; desactivar el concepto, fórmula propia validada, texto de recibo y parámetros `param.*` con `ParametrosEditor`, que sugiere los que la fórmula usa; cada tramo nuevo copia el anterior porque la API exige tramos completos). Las fórmulas se muestran siempre con su lectura en palabras (`conceptos/lenguaje.ts`: `explicarFormula`, `explicarError`, `EJEMPLOS`); la expresión técnica es la que vale. El editor de versión (`VersionModal`) valida solo con `POST /conceptos/validar-formula` (800 ms después de escribir), muestra errores por campo y avisos, y tiene un panel de ayuda (`AyudaFormulas`, desde `GET /conceptos/ayuda-formulas`) que inserta funciones, variables, bases y conceptos donde está el cursor y trae una pestaña **Ejemplos** (antigüedad, presentismo, horas extra, aportes, adelantos, monto por parámetro…) con «Usar» que rellena tipo, fórmula, condición y cantidad. Los errores del backend se traducen a lenguaje simple (`PanelValidacion`).
- **Conceptos de un convenio** (`ConceptosAplicados`): lista con la fórmula en palabras; solo el superadmin aplica un concepto del sistema, edita sus `param.*`/vigencia o lo quita; el resto ve una nota que explica cómo pedirlo o personalizarlo. La aplicación es a nivel convenio, no por categoría. Las dependencias de la versión no se editan: se conservan al corregir.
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
13. Backend: no existe aplicación de conceptos por categoría (solo por convenio); un concepto SISTEMA no se liquida hasta aplicarse a un convenio y no hay forma de aplicarlo a quien está fuera de convenio; los conceptos de convenio solo los escribe el superadmin (una empresa autogestionada solo agrega conceptos propios y sobrescrituras).

## Asistente de IA (panel de chat con mascota)

Código en `src/features/asistente/`, montado una sola vez en `components/layout/Layout.tsx` (`<Asistente />`). Contrato del backend: `docs/asistente.md`.

- **Quién lo ve:** `tieneModulo("ASISTENTE") && puede("asistente.usar")`. Si no, no se renderiza nada (ni botón bloqueado).
- **Archivos:** `Asistente.tsx` (botón flotante + panel lateral, Radix Dialog no modal: no oscurece la pantalla), `Mascota.tsx` (mascota oficial: SVG que incrusta `assets/mascota-*.webp` y le suma párpados, boca y visor animados; variantes `cabeza` y `completa`, estados `reposo` / `pensando`, respeta `prefers-reduced-motion`), `api.ts` (`GET /asistente/estado`, `POST /asistente/mensajes`), `contexto.ts` (ruta actual → `pantalla` + ids numéricos de `/liquidaciones/:id/legajos/:idll`, sugerencias por pantalla, aviso de CBU/CUIL/DNI).
- **Conversación:** solo en memoria del panel (sin `localStorage`); se manda el historial corto (hasta 10 turnos) y se pierde al recargar o cerrar sesión. Cambiar de empresa la reinicia (`key` por empresa activa).
- **Respuestas:** texto plano (`whitespace-pre-wrap`, nunca HTML), cada una con «Generada por IA» y el aviso de que los importes los calcula el sistema. Sin streaming (el backend no lo tiene): se muestra «Pensando…».
- **Accesos directos (F1):** la respuesta puede traer `enlaces` (`{ texto, ruta }`): rutas internas que el **servidor** valida (lista cerrada, ids numéricos, solo pantallas que el rol puede abrir). Se muestran como botones bajo la respuesta con `<Link>`; el frontend vuelve a comprobar que sea una ruta interna (`esRutaInterna`). El asistente no escribe URLs en el texto (el servidor las quita).
- **Errores:** 429/403/400 muestran el mensaje del servidor; 502/504 y red caída permiten «Reintentar»; 503 y `disponible:false` muestran «apagado por ahora»; tope diario agotado deshabilita el envío.
- **Ayuda:** clave `asistente` en `ayuda/contenidos.ts` (se abre con «?» desde el panel). Al cambiar ese texto hay que regenerar el conocimiento del backend (`docs/asistente.md`, sección 2).

## Botón de ayuda («Ayuda») en cada pantalla

Cada pantalla tiene un botón **Ayuda** al lado del título. Abre un panel lateral (pantalla completa en el celular) con: qué hace, para qué sirve, cómo se usa paso a paso, qué hace cada botón, permisos, qué cambia según la modalidad y dudas frecuentes. Si la pantalla tiene pestañas, el panel muestra primero la ayuda de la pestaña activa y un botón para pasar a la ayuda de toda la pantalla.

**Todo el texto está en un solo archivo: `frontend/src/ayuda/contenidos.ts`.** No hace falta tocar nada más para editar o agregar una ayuda.

### Editar una ayuda

Buscá la pantalla por su ruta (`"/legajos"`, `"/liquidaciones/:id"`…) y cambiá el texto entre comillas. Escribí en lenguaje simple y con «vos». Los campos son opcionales salvo `titulo` y `resumen`; lo que no pongas, no se muestra:

| Campo | Qué es |
|---|---|
| `titulo`, `resumen` | Título del panel y qué hace la pantalla. |
| `paraQueSirve` | Para qué se usa en el trabajo diario. |
| `pasos` | Lista del paso a paso, en orden. |
| `botones` | Lista de `{ nombre, detalle }` de botones o campos. |
| `quienPuede` | Permiso o rol necesario. |
| `modalidad` | Qué cambia entre tercerizada y autogestión. |
| `dudas` | Lista de `{ pregunta, respuesta }`; se despliegan al tocar. |
| `pestanas` | Ayuda propia por pestaña (ver abajo). |

### Ayuda por pestaña

Dentro de la pantalla agregá `pestanas: { <id>: { ...mismos campos } }`. El `<id>` es el `id` de la pestaña en su pantalla (por ejemplo `{ id: "condiciones", label: "Condiciones" }` en `LegajoDetallePage.tsx`). Las pestañas (`components/ui/Tabs`) avisan solas cuál está activa; no hay que cablear nada. Una pestaña sin entrada usa la ayuda general.

### Agregar la ayuda de una pantalla nueva

1. Después de sumar la pantalla en `app/pantallas.ts` (ver arriba), agregá en `AYUDAS` una entrada con **la misma `ruta`** que usaste ahí (por ejemplo `"/vacaciones"`).
2. Listo: el `Layout` pone el botón en el encabezado solo, para toda pantalla del registro que tenga ayuda. Sin entrada, el botón no aparece.

### Ayuda fuera de una pantalla del registro

`AyudaPanel` también se puede usar directo (`<AyudaPanel clave="mi-cuenta" abierto={...} onCambiar={...} />`). Así se usa «Mi cuenta», desde el menú de la cuenta en la barra de arriba. El componente está en `src/ayuda/AyudaModulo.tsx`.


## Plataforma vs. empresa (menú y contexto)

Cada pantalla pertenece a un ámbito (`plataforma`, `catalogo` o `empresa`) definido en `src/app/menu.ts`: de ahí salen las secciones del menú del equipo, la barra «Plataforma Vetria › Operando», la línea «Quién la usa» y el aviso de solo lectura. Al agregar una pantalla de administración de la plataforma, sumá su ruta al conjunto `PLATAFORMA` (o `CATALOGO`) de ese archivo. Los textos de cada módulo viven en `src/app/modulos.ts`. Ver `docs/plataforma-vs-clientes.md`.
