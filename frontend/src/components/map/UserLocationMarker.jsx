import { Circle, Marker, Popup } from 'react-leaflet';
import { createBadgeIcon, MAP_COLORS } from './mapConfig.js';

const userIcon = createBadgeIcon({ label: 'U', kind: 'user' });

const UserLocationMarker = ({ position, accuracy, label = 'Your location' }) => {
  if (!position) return null;
  return (
    <>
      <Marker position={position} icon={userIcon}>
        <Popup>
          <div className="text-xs leading-5 text-[#171717]">
            <strong className="block font-bold">{label}</strong>
            <span className="block font-mono text-[11px] text-[#525252]">
              {position[0].toFixed(5)}, {position[1].toFixed(5)}
            </span>
            {accuracy > 0 && (
              <span className="block text-[11px] text-[#525252]">Accuracy: ±{Math.round(accuracy)} m</span>
            )}
          </div>
        </Popup>
      </Marker>
      {accuracy > 0 && (
        <Circle
          center={position}
          radius={Math.min(accuracy, 2000)}
          pathOptions={{
            color: MAP_COLORS.text,
            fillColor: '#E5E7EB',
            fillOpacity: 0.2,
            weight: 1
          }}
        />
      )}
    </>
  );
};

export default UserLocationMarker;
