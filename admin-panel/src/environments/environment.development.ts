// Desarrollo: `ng serve` corre en :4200 y el backend Express en :3000.
// El backend habilita CORS para este origen (ver routes/api.js).
// apiKey debe coincidir con ADMIN_API_KEY en el .env del backend.
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api',
  apiKey: '037062a96c4fb8c2ede8e6db28ae7b4c9716b8657f112e62d14e148aabddecff',
};
