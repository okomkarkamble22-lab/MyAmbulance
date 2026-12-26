import environment from '../config/environment.js';

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees) => (degrees * Math.PI) / 180;

export const isValidLatLng = (latitude, longitude) => Number.isFinite(Number(latitude))
  && Number.isFinite(Number(longitude))
  && Number(latitude) >= -90 && Number(latitude) <= 90
  && Number(longitude) >= -180 && Number(longitude) <= 180;

export const toLatLngTuple = (source) => {
  if (!source) return null;
  if (Array.isArray(source) && source.length === 2 && isValidLatLng(source[0], source[1])) {
    return [Number(source[0]), Number(source[1])];
  }
  if (source.coordinates?.length === 2 && isValidLatLng(source.coordinates[1], source.coordinates[0])) {
    return [Number(source.coordinates[1]), Number(source.coordinates[0])];
  }
  if (source.latitude != null && source.longitude != null && isValidLatLng(source.latitude, source.longitude)) {
    return [Number(source.latitude), Number(source.longitude)];
  }
  return null;
};

/**
 * Computes straight-line (great-circle) distance in kilometers using the Haversine formula.
 * This is explicitly NOT a road distance or ETA.
 */
export const calculateStraightLineDistanceKm = (from, to) => {
  const start = toLatLngTuple(from);
  const end = toLatLngTuple(to);
  if (!start || !end) return null;
  const dLat = toRadians(end[0] - start[0]);
  const dLon = toRadians(end[1] - start[1]);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(start[0])) * Math.cos(toRadians(end[0])) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
};

export const isLocationTimestampStale = (recordedAt, thresholdMs = environment.locationStaleAfterMs) => {
  if (!recordedAt) return false;
  const timestamp = new Date(recordedAt).getTime();
  if (!Number.isFinite(timestamp)) return false;
  return Date.now() - timestamp > thresholdMs;
};

export const formatDistance = (km) => {
  if (km == null || !Number.isFinite(km)) return 'Unavailable';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(km < 10 ? 2 : 1)} km`;
};

export const formatDuration = (seconds) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return 'Unavailable';
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining ? `${hours} hr ${remaining} min` : `${hours} hr`;
};

/**
 * Fetches an actual road route from a configured OSRM-compatible endpoint.
 * Returns { available: false } when no routing server is configured or reachable.
 * Never fabricates routes or ETAs.
 */
export const fetchRoadRoute = async (from, to, { signal } = {}) => {
  const baseUrl = environment.routingApiUrl?.trim();
  const start = toLatLngTuple(from);
  const end = toLatLngTuple(to);
  if (!baseUrl || !start || !end) return { available: false, reason: 'not_configured' };

  const url = `${baseUrl.replace(/\/$/, '')}/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return { available: false, reason: 'http_error' };
    const data = await response.json();
    const route = data?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return { available: false, reason: 'no_route' };
    return {
      available: true,
      positions: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceKm: Math.round((route.distance / 1000) * 100) / 100,
      durationSeconds: Math.round(route.duration)
    };
  } catch {
    return { available: false, reason: 'network_error' };
  }
};

/**
 * Searches pickup place names using a configured Nominatim-compatible geocoding server.
 * Never runs automatically on mount or overwrites manual selections.
 */
export const searchPickupPlaces = async (query, { signal } = {}) => {
  const baseUrl = environment.geocodingApiUrl?.trim();
  if (!baseUrl || !query?.trim()) return { available: false, items: [], reason: 'not_configured' };

  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}format=json&limit=5&q=${encodeURIComponent(query.trim())}`;
  try {
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return { available: false, items: [], reason: 'http_error' };
    const rows = await response.json();
    const items = Array.isArray(rows)
      ? rows
        .filter((row) => isValidLatLng(row.lat, row.lon))
        .map((row) => ({
          id: String(row.place_id || `${row.lat},${row.lon}`),
          label: row.display_name || `${row.lat}, ${row.lon}`,
          latitude: Number(row.lat),
          longitude: Number(row.lon)
        }))
      : [];
    return { available: true, items };
  } catch {
    return { available: false, items: [], reason: 'network_error' };
  }
};
