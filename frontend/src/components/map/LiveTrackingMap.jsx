import { useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { divIcon, latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';

const markerIcon = (kind) => divIcon({
  className: `map-marker map-marker-${kind}`,
  html: kind === 'ambulance' ? 'A' : kind === 'hospital' ? 'H' : 'U',
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

const MapViewport = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
      if (points.length > 1) map.fitBounds(latLngBounds(points), { padding: [35, 35], maxZoom: 15 });
      else if (points[0]) map.setView(points[0], Math.max(map.getZoom(), 13));
    }, 50);
    return () => clearTimeout(timer);
  }, [map, points]);
  return null;
};

const LiveTrackingMap = ({ pickup, ambulance, destination, accuracy }) => {
  const points = [pickup, ambulance, destination].filter(Boolean);
  const center = points[0] || [20.5937, 78.9629];
  return <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100">
    <MapContainer center={center} zoom={13} className="h-[340px] w-full sm:h-[420px]" scrollWheelZoom>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <MapViewport points={points} />
      {pickup && <Marker position={pickup} icon={markerIcon('user')}><Popup>Pickup location</Popup></Marker>}
      {ambulance && <Marker position={ambulance} icon={markerIcon('ambulance')}><Popup>Ambulance location</Popup></Marker>}
      {destination && <Marker position={destination} icon={markerIcon('hospital')}><Popup>Destination hospital</Popup></Marker>}
      {ambulance && accuracy > 0 && <Circle center={ambulance} radius={accuracy} pathOptions={{ color: '#F97316', fillColor: '#FFF1E8', fillOpacity: 0.25 }} />}
    </MapContainer>
    <div className="pointer-events-none absolute bottom-3 left-3 z-[1000] flex flex-wrap gap-2 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-neutral-700 shadow-sm">
      <span><i className="map-legend-dot map-legend-user" />Pickup</span><span><i className="map-legend-dot map-legend-ambulance" />Ambulance</span><span><i className="map-legend-dot map-legend-hospital" />Hospital</span>
    </div>
  </div>;
};

export default LiveTrackingMap;
