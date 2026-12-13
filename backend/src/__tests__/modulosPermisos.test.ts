import { describe, expect, it } from "vitest";
import { modulosQueHabilitan, permisosSinModulo, recortarParaSoporte, recortarPorModulos } from "../services/modulosPermisos";

describe("permisos y módulos", () => {
  it("cada familia depende de sus módulos; lo demás de ninguno", () => {
    expect(modulosQueHabilitan("liquidaciones.calcular")).toEqual(["LIQUIDACION"]);
    expect(modulosQueHabilitan("recibos.ver")).toEqual(["LIQUIDACION"]);
    expect(modulosQueHabilitan("novedades.crear")).toEqual(["PRESENTISMO", "IMPORTACION"]);
    expect(modulosQueHabilitan("portal.ver_recibo")).toEqual(["PORTAL"]);
    expect(modulosQueHabilitan("legajos.ver")).toBeNull();
    expect(modulosQueHabilitan("usuarios.crear")).toBeNull();
  });

  it("detecta los permisos de módulos no habilitados (alcanza con uno de la lista)", () => {
    const activos = new Set(["PRESENTISMO"]);
    expect(permisosSinModulo(["legajos.ver", "novedades.ver", "periodos.ver", "liquidaciones.ver", "reportes.ver"], activos)).toEqual(["liquidaciones.ver", "reportes.ver"]);
    expect(permisosSinModulo(["novedades.ver"], new Set(["IMPORTACION"]))).toEqual([]);
  });

  it("recorta por los módulos del miembro", () => {
    const r = recortarPorModulos(["legajos.ver", "liquidaciones.ver", "importaciones.importar"], new Set(["IMPORTACION"]));
    expect([...r].sort()).toEqual(["importaciones.importar", "legajos.ver"]);
  });

  it("modo soporte (autogestión): solo lectura, sin recibos, auditoría, CBU, documentos ni exportar", () => {
    const base = ["legajos.ver", "legajos.editar", "legajos.ver_remuneracion", "legajos.ver_datos_bancarios", "legajos.ver_documentos", "recibos.ver", "recibos.generar", "auditoria.ver", "liquidaciones.ver", "liquidaciones.calcular", "liquidaciones.exportar", "usuarios.ver", "usuarios.crear", "portal.ver_perfil"];
    expect([...recortarParaSoporte(base)].sort()).toEqual(["legajos.ver", "legajos.ver_remuneracion", "liquidaciones.ver", "usuarios.ver"]);
  });
});
