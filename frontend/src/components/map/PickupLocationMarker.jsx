import { Marker, Popup } from 'react-leaflet';
import { createBadgeIcon } from './mapConfig.js';

const pickupIcon = createBadgeIcon({ label: 'P', kind: 'pickup' });

const PickupLocationMarker = ({ position, description, onDragEnd }) => {
  if (!position) return null;
  return (
    <Marker
      position={position}
      icon={pickupIcon}
      draggable={Boolean(onDragEnd)}
      eventHandlers={onDragEnd ? {
        dragend: (event) => {
          const { lat, lng } = event.target.getLatLng();
          onDragEnd(lat, lng);
        }
      } : undefined}
    >
      <Popup>
        <div className="text-xs leading-5 text-[#171717]">
          <strong className="block font-bold">Pickup location</strong>
          {description && <span className="block text-[#525252]">{description}</span>}
          <span className="mt-0.5 block font-mono text-[11px] text-[#525252]">
            {position[0].toFixed(5)}, {position[1].toFixed(5)}
          </span>
        </div>
      </Popup>
    </Marker>
  );
};

export default PickupLocationMarker;
