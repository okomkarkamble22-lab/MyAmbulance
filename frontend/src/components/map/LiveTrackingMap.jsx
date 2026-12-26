import { useMemo } from 'react';
import { Polyline } from 'react-leaflet';
import AmbulanceMap from './AmbulanceMap.jsx';
import AmbulanceMarker from './AmbulanceMarker.jsx';
import HospitalMarker from './HospitalMarker.jsx';
import PickupLocationMarker from './PickupLocationMarker.jsx';
import UserLocationMarker from './UserLocationMarker.jsx';
import { MAP_COLORS } from './mapConfig.js';

const LiveTrackingMap = ({
  pickup = null,
  pickupDescription = '',
  ambulance = null,
  ambulances = [],
  destination = null,
  destinationName = '',
  destinationAddress = '',
  userLocation = null,
  userAccuracy = null,
  accuracy = null,
  heading = null,
  speed = null,
  updatedAt = null,
  isStale = false,
  ambulanceTitle = 'Assigned ambulance',
  ambulanceSubtitle = '',
  selectedAmbulanceId = null,
  onSelectAmbulance = null,
  onSelectPickup = null,
  roadRoute = null,
  heightClass = 'h-[340px] sm:h-[420px]',
  ariaLabel = 'Live ambulance tracking map'
}) => {
  const normalizedAmbulances = useMemo(() => {
    if (ambulances.length > 0) return ambulances;
    if (!ambulance) return [];
    return [{
      id: 'primary-ambulance',
      position: ambulance,
      title: ambulanceTitle,
      subtitle: ambulanceSubtitle,
      accuracy,
      heading,
      speed,
      updatedAt,
      isStale
    }];
  }, [accuracy, ambulance, ambulances, ambulanceSubtitle, ambulanceTitle, heading, isStale, speed, updatedAt]);

  const points = useMemo(() => {
    const collected = [];
    if (pickup) collected.push(pickup);
    if (destination) collected.push(destination);
    if (userLocation) collected.push(userLocation);
    for (const item of normalizedAmbulances) {
      if (item.position) collected.push(item.position);
    }
    return collected;
  }, [destination, normalizedAmbulances, pickup, userLocation]);

  // Fit bounds when marker composition changes, allowing users to pan/zoom freely during live ticks.
  const autoFitKey = useMemo(
    () => [
      pickup ? 'P' : '',
      destination ? 'H' : '',
      userLocation ? 'U' : '',
      normalizedAmbulances.length ? `A${normalizedAmbulances.map((a) => a.id).join(',')}` : ''
    ].filter(Boolean).join('|'),
    [destination, normalizedAmbulances, pickup, userLocation]
  );

  const legend = (
    <div className="pointer-events-none absolute bottom-3 left-3 z-[1000] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-neutral-200/80 bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#525252] shadow-sm">
      {pickup && <span className="inline-flex items-center"><i className="map-legend-dot map-legend-pickup" />Pickup</span>}
      {userLocation && <span className="inline-flex items-center"><i className="map-legend-dot map-legend-user" />You</span>}
      {normalizedAmbulances.length > 0 && (
        <span className="inline-flex items-center">
          <i className={`map-legend-dot ${isStale ? 'map-legend-stale' : 'map-legend-ambulance'}`} />
          Ambulance{normalizedAmbulances.length > 1 ? 's' : ''}
        </span>
      )}
      {destination && <span className="inline-flex items-center"><i className="map-legend-dot map-legend-hospital" />Hospital</span>}
      {!points.length && <span>Click map or enter coordinates</span>}
    </div>
  );

  return (
    <AmbulanceMap
      points={points}
      focusPoint={ambulance || pickup || destination || userLocation}
      autoFitKey={autoFitKey}
      heightClass={heightClass}
      ariaLabel={ariaLabel}
      onMapClick={onSelectPickup}
      legend={legend}
    >
      {roadRoute?.available && roadRoute.positions?.length > 1 && (
        <Polyline
          positions={roadRoute.positions}
          pathOptions={{ color: MAP_COLORS.primary, weight: 4, opacity: 0.8 }}
        />
      )}
      <UserLocationMarker position={userLocation} accuracy={userAccuracy} />
      <PickupLocationMarker
        position={pickup}
        description={pickupDescription}
        onDragEnd={onSelectPickup}
      />
      <HospitalMarker
        position={destination}
        name={destinationName}
        address={destinationAddress}
      />
      {normalizedAmbulances.map((item) => (
        <AmbulanceMarker
          key={item.id}
          position={item.position}
          label={item.label || 'A'}
          title={item.title || 'Ambulance'}
          subtitle={item.subtitle}
          selected={Boolean(selectedAmbulanceId && item.id === selectedAmbulanceId)}
          stale={Boolean(item.isStale)}
          accuracy={item.accuracy}
          heading={item.heading}
          speed={item.speed}
          updatedAt={item.updatedAt}
          onClick={onSelectAmbulance ? () => onSelectAmbulance(item.id) : undefined}
        />
      ))}
    </AmbulanceMap>
  );
};

export default LiveTrackingMap;
