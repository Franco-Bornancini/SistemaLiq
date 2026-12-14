// Supabase Auth exige un email. Las cuentas que se dan de alta sin email (acceso solo por DNI)
// reciben uno interno derivado del DNI. El dominio `.invalid` (RFC 2606) nunca existe: no recibe
// correo, así que la recuperación de contraseña por email no aplica a estas cuentas.
export const DOMINIO_EMAIL_INTERNO = "vetria-interno.invalid";
export const emailInterno = (dni: string) => `${dni}@${DOMINIO_EMAIL_INTERNO}`;
export const esEmailInterno = (email: string) => email.toLowerCase().endsWith(`@${DOMINIO_EMAIL_INTERNO}`);
