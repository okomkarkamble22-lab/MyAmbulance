import { Marker, Popup } from 'react-leaflet';
import { createBadgeIcon } from './mapConfig.js';

const hospitalIcon = createBadgeIcon({ label: 'H', kind: 'hospital' });

const HospitalMarker = ({ position, name, address }) => {
  if (!position) return null;
  return (
    <Marker position={position} icon={hospitalIcon}>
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
