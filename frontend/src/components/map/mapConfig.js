import L, { divIcon } from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import environment from '../../config/environment.js';

// Fix default Leaflet marker asset URLs for Vite production builds.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow
});

export const MAP_COLORS = Object.freeze({
  primary: '#DC2626',
  secondary: '#B91C1C',
  accent: '#F97316',
  background: '#FAFAFA',
  lightAccent: '#FFF1E8',
  text: '#171717',
  secondaryText: '#525252',
  success: '#16A34A'
});

export const DEFAULT_MAP_CENTER = [20.5937, 78.9629];
export const DEFAULT_MAP_ZOOM = 5;
export const FOCUSED_MAP_ZOOM = 14;

export const TILE_CONFIG = Object.freeze({
  url: environment.tileServerUrl,
  attribution: environment.tileAttribution
});

export const createBadgeIcon = ({ label, kind, selected = false, stale = false, heading = null }) => {
  const rotateStyle = Number.isFinite(heading) && kind === 'ambulance'
    ? `transform: rotate(${Math.round(heading)}deg);`
    : '';
  const arrow = Number.isFinite(heading) && kind === 'ambulance'
    ? `<span class="map-marker-heading" style="${rotateStyle}" aria-hidden="true"></span>`
    : '';
  const classes = [
    'map-marker',
    `map-marker-${kind}`,
    selected ? 'map-marker-selected' : '',
    stale ? 'map-marker-stale' : ''
  ].filter(Boolean).join(' ');

  return divIcon({
    className: classes,
    html: `${arrow}<span class="map-marker-label">${label}</span>`,
    iconSize: selected ? [38, 38] : [32, 32],
    iconAnchor: selected ? [19, 19] : [16, 16],
    popupAnchor: [0, selected ? -19 : -16]
  });
};
