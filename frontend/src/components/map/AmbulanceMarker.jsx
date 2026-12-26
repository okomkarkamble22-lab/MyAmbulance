import { Circle, Marker, Popup } from 'react-leaflet';
import { createBadgeIcon, MAP_COLORS } from './mapConfig.js';

const AmbulanceMarker = ({
  position,
  label = 'A',
  title = 'Ambulance',
  subtitle,
  selected = false,
  stale = false,
  accuracy,
  heading,
  speed,
  updatedAt,
  onClick
}) => {
  if (!position) return null;
  const icon = createBadgeIcon({ label, kind: 'ambulance', selected, stale, heading });
  return (
    <>
      <Marker
        position={position}
        icon={icon}
        zIndexOffset={selected ? 500 : 300}
        eventHandlers={onClick ? { click: onClick } : undefined}
      >
        <Popup>
          <div className="text-xs leading-5 text-[#171717]">
            <strong className="block font-bold text-[#DC2626]">{title}</strong>
            {subtitle && <span className="block text-[#525252]">{subtitle}</span>}
            <span className="mt-0.5 block font-mono text-[11px] text-[#525252]">
              {position[0].toFixed(5)}, {position[1].toFixed(5)}
            </span>
            {accuracy > 0 && (
              <span className="block text-[11px] text-[#525252]">Accuracy: ±{Math.round(accuracy)} m</span>
            )}
            {Number.isFinite(speed) && speed >= 0 && (
              <span className="block text-[11px] text-[#525252]">Speed: {(speed * 3.6).toFixed(1)} km/h</span>
            )}
            {updatedAt && (
              <span className={`block text-[11px] font-semibold ${stale ? 'text-[#F97316]' : 'text-[#16A34A]'}`}>
                {stale ? 'Stale · ' : 'Updated '}{new Date(updatedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        </Popup>
      </Marker>
      {accuracy > 0 && (
        <Circle
          center={position}
          radius={Math.min(accuracy, 2000)}
          pathOptions={{
            color: stale ? MAP_COLORS.accent : MAP_COLORS.primary,
            fillColor: MAP_COLORS.lightAccent,
            fillOpacity: 0.25,
            weight: 1.5
          }}
        />
      )}
    </>
  );
};

export default AmbulanceMarker;
