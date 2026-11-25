// Validación de CBU (22 dígitos, dos bloques con dígito verificador cada uno).
// Es aritmética pública del BCRA, no un valor normativo que cambie.
//   Bloque 1: 7 dígitos (banco 3 + sucursal 4) + 1 verificador. Pesos 7-1-3-9-7-1-3.
//   Bloque 2: 13 dígitos (cuenta) + 1 verificador. Pesos 3-9-7-1-3-9-7-1-3-9-7-1-3.
//   Verificador = (10 - (suma mod 10)) mod 10.
const P1 = [7, 1, 3, 9, 7, 1, 3];
const P2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];

function verificador(digitos: string, pesos: number[]): number {
  const suma = pesos.reduce((a, p, i) => a + p * Number(digitos[i]), 0);
  return (10 - (suma % 10)) % 10;
}

export function cbuValido(cbu: string): boolean {
  if (!/^\d{22}$/.test(cbu)) return false;
  return (
    verificador(cbu.slice(0, 7), P1) === Number(cbu[7]) &&
    verificador(cbu.slice(8, 21), P2) === Number(cbu[21])
  );
}

// Primeros 3 dígitos: código de entidad (coincide con bancos.codigo).
export const bancoDeCbu = (cbu: string) => cbu.slice(0, 3);

// Para armar CBU válidos en pruebas.
export function armarCbu(bloque1Sin: string, cuenta13: string): string {
  return bloque1Sin + verificador(bloque1Sin, P1) + cuenta13 + verificador(cuenta13, P2);
}
