import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AmbulanceMap from '../map/AmbulanceMap.jsx';
import AmbulanceMarker from '../map/AmbulanceMarker.jsx';
import PickupLocationMarker from '../map/PickupLocationMarker.jsx';
import { searchAmbulances } from '../../services/ambulance.js';
import { toLatLngTuple, formatDistance } from '../../utils/geo.js';

const pune = [18.5204, 73.8567];

export default function NearbyFleet({ pickup, onPickup, onLocate, locating, message, hospital, description }) {
  const [vehicles, setVehicles] = useState([]);
  const [state, setState] = useState('loading');
  const point = toLatLngTuple(pickup);
  const [latitude, longitude] = point || pune;

  useEffect(() => {
    let active = true;
    let timer;
    setState('loading');
    setVehicles([]);
    async function refresh() {
      try {
        const { data } = await searchAmbulances({ latitude, longitude });
        if (active) {
          setVehicles(data.data.items);
          setState('ready');
        }
      } catch {
        if (active) {
          setVehicles([]);
          setState('error');
        }
      } finally {
        if (active) timer = setTimeout(refresh, 15000);
      }
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [latitude, longitude]);

  return <section className="hp-section hp-fleet" id="fleet">
    <div className="hp-container">
      <header className="hp-section-heading"><h2>Find ambulances near you</h2>
        <p>{point ? 'Showing vehicles within 25 km of your pickup.' : 'Showing vehicles within 25 km of central Pune. Tap the map to change your pickup.'}</p>
        <button className="hp-button hp-button-outline" disabled={locating} onClick={onLocate}>{locating ? 'Locating…' : 'Use my location'}</button>
        {message && <p role="status">{message}</p>}
      </header>
      <div className="hp-fleet-panel">
        <AmbulanceMap center={pune} zoom={12} heightClass="h-[360px] md:h-[520px]" points={[...(point ? [point] : []), ...vehicles.map(v => toLatLngTuple(v.location)).filter(Boolean)]} autoFitKey={latitude + ',' + longitude + ':' + vehicles.map(v => v.id).join(',')} focusPoint={point} onMapClick={onPickup}>
          {point && <PickupLocationMarker position={point} onDragEnd={onPickup} description={description} />}
          {vehicles.map(v => <AmbulanceMarker key={v.id} position={toLatLngTuple(v.location)} title={(v.demoLocation ? 'Demo ' : '') + v.category + ' ambulance'} subtitle={v.hospital?.name} updatedAt={v.locationRecordedAt}/>)}
        </AmbulanceMap>
        <div className="hp-fleet-list"><div>
          <h3>Available ambulances</h3>
          {state === 'loading' && <p role="status">Checking availability…</p>}
          {state === 'error' && <p role="alert">Availability could not be loaded. Retrying shortly.</p>}
          {state === 'ready' && !vehicles.length && <p>No available vehicles with a recent location in this area. Availability refreshes automatically.</p>}
          {vehicles.map(v => <article key={v.id}><strong>{v.category} ambulance</strong>{v.demoLocation && <p>Demo vehicle · simulated location</p>}<p>{v.hospital?.name} · {formatDistance(v.distanceKm)}</p>
            <Link className="hp-button hp-button-outline" to={'/ambulance/' + v.id} state={{ booking: { preferredAmbulanceId: v.id, requestedCategory: v.category, destinationHospitalId: hospital, pickupDescription: description, ...(point && { latitude, longitude }) } }}>View details</Link>
          </article>)}
        </div></div>
      </div>
    </div>
  </section>;
}
