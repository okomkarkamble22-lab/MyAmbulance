import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  FOCUSED_MAP_ZOOM,
  TILE_CONFIG
} from './mapConfig.js';
import MapControls from './MapControls.jsx';

const MapResizeWatcher = () => {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const timer = setTimeout(() => map.invalidateSize(), 60);
    if (typeof ResizeObserver === 'undefined' || !container) {
      return () => clearTimeout(timer);
    }
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [map]);
  return null;
};

const MapViewportSync = ({ points, autoFitKey, focusPoint }) => {
  const map = useMap();
  const lastFitKeyRef = useRef('');

  useEffect(() => {
    if (!points.length) return;
    if (autoFitKey && lastFitKeyRef.current === autoFitKey) return;
    lastFitKeyRef.current = autoFitKey;

    if (points.length > 1) {
      map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
    } else if (focusPoint) {
      map.setView(focusPoint, Math.max(map.getZoom(), FOCUSED_MAP_ZOOM));
    } else {
      map.setView(points[0], Math.max(map.getZoom(), FOCUSED_MAP_ZOOM));
    }
  }, [autoFitKey, focusPoint, map, points]);

  return null;
};

const MapClickHandler = ({ onMapClick }) => {
  useMapEvents({
    click: (event) => {
      if (onMapClick) onMapClick(event.latlng.lat, event.latlng.lng);
    }
  });
  return null;
};

const AmbulanceMap = ({
  center = DEFAULT_MAP_CENTER,
  zoom = DEFAULT_MAP_ZOOM,
  points = [],
  focusPoint = null,
  autoFitKey = '',
  heightClass = 'h-[320px] sm:h-[400px]',
  ariaLabel = 'Ambulance map',
  onMapClick,
  showControls = true,
  legend = null,
  tiles = TILE_CONFIG,
  children
}) => {
  const validPoints = useMemo(
    () => points.filter((point) => Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1])),
    [points]
  );

  // Only re-fit automatically when the marker count/key changes, never on every micro-tick.
  const effectiveFitKey = autoFitKey || `${validPoints.length}`;
  const effectiveCenter = validPoints[0] || center;
  const effectiveZoom = validPoints.length ? FOCUSED_MAP_ZOOM : zoom;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-[#FAFAFA]">
      <MapContainer
        center={effectiveCenter}
        zoom={effectiveZoom}
        zoomControl={false}
        scrollWheelZoom
        className={`${heightClass} w-full ${onMapClick ? 'cursor-crosshair' : ''}`}
        aria-label={ariaLabel}
      >
        <TileLayer attribution={tiles.attribution} url={tiles.url} />
        <MapResizeWatcher />
        <MapViewportSync points={validPoints} autoFitKey={effectiveFitKey} focusPoint={focusPoint} />
        {onMapClick && <MapClickHandler onMapClick={onMapClick} />}
        {children}
        {showControls && <MapControls points={validPoints} focusPoint={focusPoint} />}
      </MapContainer>
      {legend}
    </div>
  );
};

export default AmbulanceMap;
