# Equipo de Vetria: entrada sin empresa y seguimiento de la cartera

Diseño de dos cambios pedidos por Franco (superadmin). Complementa `cuentas-y-roles.md` y `modelo-dos-ramas.md`.

## 1. Por qué hoy el equipo «cae» en una empresa

- **Frontend** (`contexts/AuthContext.tsx`): si no hay empresa elegida, `base` toma la primera empresa que no es interna y la deja activa. Además recuerda la última en `localStorage` y la reactiva sola al volver.
- **Backend** (`middleware/empresaActiva.middleware.ts`): un miembro del equipo sin `X-Empresa-Id` recibe «la primera empresa accesible» (menor id). El superadmin no: sin header queda sin empresa.

## 2. Entrada sin empresa activa

Regla: **el equipo (superadmin y miembros) entra sin empresa activa y elige.**

- El frontend ya no elige una empresa por defecto para el equipo. Las empresas cliente siguen igual (una sola empresa = esa).
- La elección vive en `sessionStorage` (sobrevive a recargar la pestaña, se pierde al cerrarla). La última empresa usada queda en `localStorage` **solo como sugerencia**: aparece como botón «Seguir en X» en Inicio y en el aviso de las pantallas de empresa, nunca se activa sola.
- Una pantalla que necesita empresa (`/legajos`, `/liquidaciones`…) sin empresa elegida muestra «Elegí en qué empresa trabajar» con la lista de empresas a las que el miembro puede entrar (la misma del selector de arriba). No es un error ni «sin permiso».
- El backend deja de adivinar: un miembro del equipo sin `X-Empresa-Id` queda sin empresa activa (igual que el superadmin) y las rutas de empresa responden 400 «elegí una empresa». Cambiar de empresa sigue validando acceso en cada request (cartera, alcance, suspensión) y registrando `ACCESO_EQUIPO`.

## 3. Seguimiento de la cartera (permiso nuevo)

Hoy cualquier miembro ve el panel de cartera y el tablero de lo que tiene a su alcance. Se agrega un permiso explícito, **por miembro** (decisión de diseño: por miembro y no por rol, porque el superadmin ya configura alcance, módulos y catálogo por miembro en la pantalla Equipo):

`EquipoMiembro.vistaSeguimiento` (enum `VistaSeguimiento`):

| Valor | Qué ve en el tablero y la cartera |
|---|---|
| `NINGUNA` (por defecto) | Nada: ni el tablero ni el panel de cartera (403 en el servidor, se ocultan en Inicio). Sigue operando las empresas que le tocan desde el selector. |
| `ASIGNADAS` | Solo las empresas de **su cartera** (grupos y empresas asignadas), aunque tenga alcance «todas». |
| `TODAS` | Todas las empresas que su alcance le permite mirar. Exige alcance `TODAS_LECTURA` (el servidor lo valida). |

- Superadmin: siempre ve todo.
- Valores iniciales (migración): los miembros existentes conservan lo que ven hoy: `TODAS` si ya tenían alcance «todas las empresas», `ASIGNADAS` si no. Los miembros nuevos arrancan en `NINGUNA` (seguro por defecto).
- Solo el superadmin lo asigna (pantalla Equipo, sección «Seguimiento de la cartera»). El cambio queda en la auditoría como el resto de la configuración del miembro.
- Se aplica **en el servidor** (`services/cartera.service.ts`, `services/tablero.service.ts` vía `empresasDeSeguimiento`). El frontend solo oculta lo que el servidor ya no devuelve. Un miembro sin permiso no recibe ni los nombres de las empresas ajenas por esta vía.
- Se mantiene el recorte por módulos: cada dato sale solo si el miembro tiene el módulo que lo respalda.

## 4. Qué muestra el seguimiento por empresa

Se reutiliza el panel de cartera y se suman señales **baratas** (contadores en SQL, sin ejecutar fórmulas):

- Legajos activos.
- Período abierto actual (mes) o «sin período».
- **Etapa** de avance derivada de lo operativo de la puesta en marcha (`docs/puesta-en-marcha.md`, pasos 7 a 13): `Sin legajos` → `Sin período` → `Novedades por aprobar` → `Liquidación en curso` → `Con errores` → `Al día` (último período cerrado = mes anterior o posterior). Los pasos de catálogo (convenio, escalas, conceptos, parámetros) son compartidos por todas las empresas y no se repiten por empresa.
- **Atrasada**: tercerizada cuyo último período cerrado es anterior al mes pasado (misma regla que «atención» del tablero).
- Marca «fuera de tu cartera» cuando la mira por alcance «todas».
- Desde la fila se puede ir a la guía de puesta en marcha de esa empresa si el miembro puede entrar a ella.

Orden y filtros: la vista sugiere primero lo trabado o atrasado (con error, atrasadas, novedades sin aprobar).

## 5. Fuera de alcance / decisiones abiertas

- Permisos de seguimiento **por empresa o grupo** distintos a la cartera: hoy el recorte es la cartera ya asignada (ASIGNADAS) o todo (TODAS). Se eligió lo simple y seguro; si Franco quiere un tercer nivel («solo este grupo»), se resuelve asignando el grupo en la cartera.
- No se agregan roles nuevos: el permiso es un atributo del miembro, como el alcance.
