/** Cookie with the code of the Facebook connection that this browser started. */
export const META_STATE_COOKIE = 'meta_oauth_state';

/** What the panel says when the browser comes back from Facebook without a connection. */
const META_CONNECTION_ERRORS: Record<string, string> = {
  not_authorized: 'Facebook no autorizó la conexión. Inténtalo de nuevo y acepta los permisos.',
  unauthorized: 'Tu sesión terminó antes de completar la conexión. Entra de nuevo y repite la conexión.',
  state_mismatch: 'La conexión venció o se empezó en otro navegador. Vuelve a pulsar Conectar.',
  no_pages_found: 'La cuenta de Facebook no administra ninguna página.',
  not_configured: 'Falta guardar en Vercel los datos de la aplicación de Facebook.',
};

/** The address can be written by anyone, so its text is never shown: only the messages above. */
export function metaConnectionError(reason: string): string {
  return Object.hasOwn(META_CONNECTION_ERRORS, reason) ? META_CONNECTION_ERRORS[reason] : 'No se pudo completar la conexión con Facebook. Inténtalo de nuevo.';
}
