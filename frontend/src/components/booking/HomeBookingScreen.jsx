import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LocateFixed, MapPin, Search, Ambulance, LoaderCircle, ChevronUp, ChevronDown, HeartPulse, Activity, Baby, Phone } from 'lucide-react';
import AmbulanceMap from '../map/AmbulanceMap.jsx';
import PickupLocationMarker from '../map/PickupLocationMarker.jsx';
import AmbulanceMarker from '../map/AmbulanceMarker.jsx';
import HospitalMarker from '../map/HospitalMarker.jsx';
import { toLatLngTuple, formatDistance } from '../../utils/geo.js';
import './HomeBookingScreen.css';

const careTypes = [
  { code: 'BLS', name: 'Basic support', use: 'First aid & oxygen', Icon: Ambulance },
  { code: 'ALS', name: 'Advanced support', use: 'Critical care en route', Icon: HeartPulse },
  { code: 'ICU', name: 'Intensive care', use: 'Continuous monitoring', Icon: Activity },
  { code: 'NEONATAL', name: 'Newborn care', use: 'Transport for infants', Icon: Baby }
];
const lightTiles = { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' };

export default function HomeBookingScreen({ form, setForm, pickup, setPickup, hospitals, hospitalState, ambulances, searchState, setSearchState, setAmbulances, message, setMessage, locationBusy, onLocate, onSearch, user, facilities }) {
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const pickupPoint = toLatLngTuple(pickup);
  const vehicles = ambulances.map(item => ({ item, position: toLatLngTuple(item.location) })).filter(item => item.position);
  const hospitalPins = hospitals.map(item => ({ item, position: toLatLngTuple(item.location || item) })).filter(item => item.position);
  const points = [...(pickupPoint ? [pickupPoint] : []), ...vehicles.map(item => item.position), ...hospitalPins.map(item => item.position)];
  const clearResults = () => { setSearchState('idle'); setAmbulances([]); setSelected(null); setMessage(''); };
  const choosePickup = (latitude, longitude) => { clearResults(); setPickup({ latitude, longitude }); setForm(current => ({ ...current, pickup: `Pickup at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}` })); };
  const bookingState = (item) => ({ pickupDescription: form.pickup, latitude: pickup?.latitude, longitude: pickup?.longitude, destinationHospitalId: form.hospital, requestedCategory: form.type, requiredFacilities: facilities, preferredAmbulanceId: item.id });
  return <section id="home" className={`booking-workspace${expanded ? ' sheet-expanded' : ''}`} aria-label="Find an ambulance">
    <aside id="booking" className="booking-sheet">
      <button className="sheet-handle" type="button" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Collapse booking panel' : 'Expand booking panel'} aria-expanded={expanded}><span/>{expanded ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}</button>
      <div className="booking-sheet-content">
        <h1>Find an ambulance</h1>
        <form onSubmit={event => { setSelected(null); onSearch(event); }}>
          <div className="booking-route"><label className="booking-input route-pickup">Pickup location<div><MapPin size={17}/><input value={form.pickup} onChange={event => setForm(current => ({ ...current, pickup: event.target.value }))} placeholder="Set pickup on the map" aria-describedby="pickup-help"/></div></label>
          <label className="booking-input route-destination">Destination hospital <span>Optional</span><select value={form.hospital} onChange={event => { clearResults(); setForm(current => ({ ...current, hospital: event.target.value })); }} disabled={hospitalState === 'loading'}><option value="">{hospitalState === 'loading' ? 'Loading hospitals…' : hospitalState === 'error' ? 'Hospitals unavailable' : 'Select hospital'}</option>{hospitals.map(hospital => <option key={hospital.id} value={hospital.id}>{hospital.name}</option>)}</select></label>
          </div>
          <button className="booking-location" type="button" disabled={locationBusy || searchState === 'loading'} onClick={() => { clearResults(); onLocate(); }}>{locationBusy ? <LoaderCircle className="booking-spin" size={16}/> : <LocateFixed size={16}/>} {locationBusy ? 'Finding your location…' : 'Use my location'}</button>
          <p id="pickup-help" className="booking-help">Tap the map to set pickup. Add a landmark above.</p>
          {hospitalState === 'error' && <p className="booking-help" role="status">Could not load hospitals. You can still search for an ambulance.</p>}
          <fieldset className="booking-types"><legend>Ambulance type</legend><div>{careTypes.map(({ code, name, use, Icon }) => <button type="button" key={code} aria-pressed={form.type === code} onClick={() => { clearResults(); setForm(current => ({ ...current, type: code })); }}><Icon size={22}/><span><b>{name}</b><small>{use}</small></span></button>)}</div></fieldset>
          {message && <p role="alert" className="booking-feedback">{message}</p>}
          <button className="booking-search" disabled={searchState === 'loading' || locationBusy}><Search size={17}/>{searchState === 'loading' ? 'Searching…' : 'Search ambulances'}</button>
        </form>
        <a className="booking-emergency" href="tel:108"><Phone size={16}/>Call 108</a>
        {searchState !== 'idle' && <section className="booking-results" aria-label="Ambulance results" aria-busy={searchState === 'loading'}>
          <h2>{searchState === 'results' ? `${ambulances.length} available` : 'Nearby ambulances'}</h2>
          {searchState === 'idle' && <p className="booking-empty">Set your pickup and search to see available ambulances.</p>}
          {searchState === 'loading' && <p className="booking-empty" role="status"><LoaderCircle className="booking-spin" size={18}/> Checking availability…</p>}
          {searchState === 'empty' && <p className="booking-empty" role="status">No ambulances match this search. Try another type or pickup location.</p>}
          {searchState === 'error' && <p className="booking-empty" role="alert">Search could not be completed. Use Search ambulances to retry.</p>}
          {searchState === 'results' && ambulances.map(item => <article key={item.id} className={`booking-result${selected === item.id ? ' selected' : ''}`}><button type="button" className="booking-result-select" onClick={() => setSelected(item.id)} aria-pressed={selected === item.id}><Ambulance size={23}/><span><b>{item.category} ambulance</b><small>{formatDistance(item.distanceKm)} straight-line distance</small><small>{item.hospital?.name || 'Operator not listed'}</small></span></button><p>{item.facilities?.map(value => value.replaceAll('_', ' ')).join(', ') || 'Equipment not listed'}</p><Link to={user?.role === 'PATIENT' ? '/patient/book' : '/login/user'} state={user?.role === 'PATIENT' ? bookingState(item) : { from: '/patient/book', booking: bookingState(item) }}>{user?.role === 'PATIENT' ? 'Review booking' : 'Sign in to book'}</Link></article>)}
        </section>}
      </div>
    </aside>
    <div className="booking-map"><AmbulanceMap tiles={lightTiles} points={points} focusPoint={pickupPoint} autoFitKey={`${pickupPoint?.join(',')}-${vehicles.map(({item}) => item.id).join(',')}-${hospitalPins.length}`} heightClass="booking-map-height" onMapClick={choosePickup} ariaLabel="Choose pickup and view ambulance locations">
      {pickupPoint && <PickupLocationMarker position={pickupPoint} description={form.pickup} onDragEnd={choosePickup}/>}
      {hospitalPins.map(({item, position}) => <HospitalMarker compact key={item.id} position={position} name={item.name} address={item.address}/>)}
      {vehicles.map(({item, position}) => <AmbulanceMarker key={item.id} position={position} title={`${item.category} ambulance`} selected={selected === item.id} onClick={() => setSelected(item.id)}/>)}
    </AmbulanceMap><div className="booking-map-caption"><MapPin size={16}/>{pickupPoint ? 'Drag the pickup pin to adjust' : 'Tap the map to set your pickup'}</div></div>
  </section>;
}
