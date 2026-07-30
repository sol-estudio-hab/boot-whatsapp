// Producción: el panel se sirve detrás del mismo dominio que el backend,
// así que la API es relativa. Ajusta si lo despliegas en otro host.
// apiKey debe coincidir con ADMIN_API_KEY en el .env del backend.
// Nota: esto queda visible en el bundle del navegador (no es un secreto real),
// solo evita que bots/escáneres genéricos golpeen la API sin pasar por el panel.
// Para un aislamiento serio, agregar login con usuario/contraseña detrás de esto.
export const environment = {
  production: true,
  apiUrl: '/api',
  apiKey: '037062a96c4fb8c2ede8e6db28ae7b4c9716b8657f112e62d14e148aabddecff',
};
