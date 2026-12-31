// Centralizes client-side environment configuration.
const environment = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  socketUrl: import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000',
  tileServerUrl: import.meta.env.VITE_TILE_SERVER_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution: import.meta.env.VITE_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  // OSRM's public demo router is free and requires no key. Deployments can
  // override it with another OSRM-compatible service.
  routingApiUrl: import.meta.env.VITE_ROUTING_API_URL || 'https://router.project-osrm.org',
  geocodingApiUrl: import.meta.env.VITE_GEOCODING_API_URL || '',
  locationStaleAfterMs: Number(import.meta.env.VITE_LOCATION_STALE_AFTER_MS) || 60 * 1000
};

export default environment;
