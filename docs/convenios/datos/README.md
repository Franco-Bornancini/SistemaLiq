# Datos de convenios (T8): borradores a validar

Origen: **ignacioonline.com.ar** (sitio de terceros, informativo y sin valor probatorio). Todo dato de esta carpeta está **A VALIDAR** contra fuente oficial antes de cargarse al catálogo. Nada de esto se importó a ninguna base.

| Archivo | Convenio | Formato | Estado |
|---|---|---|---|
| `convenio-547-08-turismo.xlsx` | CCT 547/08 Comercio, Rama Turismo (FAECyS) | `VETRIA-CONVENIO` v1 | 34 categorías, escala ago 2026 a jun 2027 (374 tramos mensuales), 14 conceptos. Lectura sin errores con `leerPlanillaConvenio` y fórmulas validadas con `validarFormulas`. Falta pasar por la vista previa del servicio de T7 (todavía no existe) |
| `convenio-42-89-sanidad-laboratorios.xlsx` | CCT 42/89 Sanidad, laboratorios (FATSA) | `VETRIA-CONVENIO` v1 | 16 categorías, escala ene a dic 2026 (192 tramos), 12 conceptos. Misma validación |
| `uocra-76-75-nov-2026.json` | CCT 76/75 UOCRA | JSON neutro | Parcial: valor hora y zonas de noviembre 2026. El motor actual no lo expresa |
| `sanidad-108-75-dic-2026.json` | CCT 108/75 Sanidad (FATSA) | JSON neutro | Parcial: básico de diciembre 2026 y adicionales observados |

Qué falta para convertir los JSON a `.xlsx`: ver `docs/convenios-catalogo-fuentes.md`, sección «Límites del motor».
