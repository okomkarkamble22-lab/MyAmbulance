import environment from '../config/environment.js';
import ApiError from '../utils/ApiError.js';

const toPoint = (value) => {
  if (!value) return null;
  if (Array.isArray(value)) return value.length === 2 ? [Number(value[0]), Number(value[1])] : null;
  if (Number.isFinite(Number(value.latitude)) && Number.isFinite(Number(value.longitude))) return [Number(value.latitude), Number(value.longitude)];
  return null;
};

export const fetchRoadRoute = async (from, to) => {
  const start = toPoint(from);
  const end = toPoint(to);
  if (!environment.routingApiUrl || !start || !end) throw new ApiError(503, 'Road routing is unavailable for this booking');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `${environment.routingApiUrl.replace(/\/$/, '')}/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Routing service responded ${response.status}`);
    const route = (await response.json())?.routes?.[0];
    if (!route?.geometry?.coordinates?.length || !Number.isFinite(route.distance)) throw new Error('Routing service returned no route');
    const positions = route.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude]);
    return { positions, distanceKm: Math.round((route.distance / 1000) * 100) / 100, durationSeconds: Math.round(route.duration || 0) };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'Road routing is temporarily unavailable. Please try again.');
  } finally { clearTimeout(timeout); }
};

export default { fetchRoadRoute };
