import { Marker, Popup, Tooltip } from 'react-leaflet';
import { divIcon } from 'leaflet';
import { createBadgeIcon } from './mapConfig.js';

const hospitalIcon = createBadgeIcon({ label: 'H', kind: 'hospital' });

const compactIcon = divIcon({ className: 'booking-hospital-pin', html: '<span aria-hidden="true">+</span>', iconSize: [24, 24], iconAnchor: [12, 12] });
const HospitalMarker = ({ position, name, address, compact = false }) => {
  if (!position) return null;
  return (
    <Marker position={position} icon={compact ? compactIcon : hospitalIcon} title={name || 'Hospital'}>
      {compact && <Tooltip direction="top" offset={[0, -12]}>{name || 'Hospital'}</Tooltip>}
      <Popup>
        <div className="text-xs leading-5 text-[#171717]">
          <strong className="block font-bold text-[#16A34A]">{name || 'Destination hospital'}</strong>
          {address && <span className="block text-[#525252]">{address}</span>}
          <span className="mt-0.5 block font-mono text-[11px] text-[#525252]">
            {position[0].toFixed(5)}, {position[1].toFixed(5)}
          </span>
        </div>
      </Popup>
    </Marker>
  );
};

export default HospitalMarker;
