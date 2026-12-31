import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LocateFixed, MapPin, Search, Ambulance, LoaderCircle, ChevronUp, ChevronDown, HeartPulse, Activity, Baby, Phone, Filter, X, Clock3 } from 'lucide-react';
import ambulanceImage from '../../assets/login/page-ambulance.png';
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

export default function HomeBookingScreen({ form, setForm, pickup, setPickup, hospitals, hospitalState, ambulances, searchState, setSearchState, setAmbulances, message, setMessage, locationBusy, onLocate, onSearch, user, facilities, setFacilities, radiusKm, setRadiusKm }) {
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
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
        <div className="find-heading"><p className="find-eyebrow"><Ambulance size={17}/>Live ambulance search</p><h1>Find ambulances near you</h1><p>Search available vehicles using their latest recorded location.</p></div>
        <div className="find-toolbar"><button type="button" className="find-filter-button" onClick={() => setFilterOpen(true)}><Filter size={16}/>Filters{(facilities.length || radiusKm !== 25) ? <b>{facilities.length + (radiusKm !== 25 ? 1 : 0)}</b> : null}</button><a href="tel:108" className="booking-emergency"><Phone size={16}/>Call 108</a></div>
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
        {searchState !== 'idle' && <section className="booking-results" aria-label="Ambulance results" aria-busy={searchState === 'loading'}>
          <h2>{searchState === 'results' ? `${ambulances.length} available` : 'Nearby ambulances'}</h2>
          {searchState === 'idle' && <p className="booking-empty">Set your pickup and search to see available ambulances.</p>}
          {searchState === 'loading' && <p className="booking-empty" role="status"><LoaderCircle className="booking-spin" size={18}/> Checking availability…</p>}
          {searchState === 'empty' && <p className="booking-empty" role="status">No available ambulance matches within {radiusKm} km. Vehicles on active trips are excluded.</p>}
          {searchState === 'empty' && user?.role === 'PATIENT' && <Link className="details-link" to="/patient/bookings">View my bookings</Link>}
          {searchState === 'error' && <p className="booking-empty" role="alert">Search could not be completed. Use Search ambulances to retry.</p>}
          {searchState === 'results' && ambulances.map(item => <article key={item.id} className={`booking-result${selected === item.id ? ' selected' : ''}`}><div className="result-image"><img src={ambulanceImage} alt="Ambulance" /></div><div className="result-main"><span className="result-status">{item.demoLocation ? 'Demo vehicle · simulated location' : 'Available now'}</span><button type="button" className="booking-result-select" onClick={() => setSelected(item.id)} aria-pressed={selected === item.id}><span><b>{item.category} Ambulance</b><small>{item.facilities?.map(value => value.replaceAll('_', ' ')).join(' · ') || 'Equipment not listed'}</small><small><MapPin size={13}/> {formatDistance(item.distanceKm)} away · {item.hospital?.name || 'Operator not listed'}</small></span></button><Link className="result-book" to={`/ambulance/${item.id}`} state={{ booking: bookingState(item) }}>View details <Search size={14}/></Link></div></article>)}
        </section>}
      </div>
    </aside>
    <div className="booking-map"><AmbulanceMap tiles={lightTiles} points={points} focusPoint={pickupPoint} autoFitKey={`${pickupPoint?.join(',')}-${vehicles.map(({item}) => item.id).join(',')}-${hospitalPins.length}`} heightClass="booking-map-height" onMapClick={choosePickup} ariaLabel="Choose pickup and view ambulance locations">
      {pickupPoint && <PickupLocationMarker position={pickupPoint} description={form.pickup} onDragEnd={choosePickup}/>}
      {hospitalPins.map(({item, position}) => <HospitalMarker compact key={item.id} position={position} name={item.name} address={item.address}/>)}
      {vehicles.map(({item, position}) => <AmbulanceMarker key={item.id} position={position} title={`${item.category} ambulance`} selected={selected === item.id} onClick={() => setSelected(item.id)}/>)}
    </AmbulanceMap><div className="booking-map-caption"><MapPin size={16}/>{pickupPoint ? 'P = pickup · + = hospital · A = ambulance' : '+ = hospital · Tap to set pickup'}</div></div>
    {filterOpen && <div className="filter-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFilterOpen(false); }}><section className="filter-modal" role="dialog" aria-modal="true" aria-labelledby="filter-title"><header><div><p className="find-eyebrow"><Filter size={17}/>Search filters</p><h2 id="filter-title">Filter ambulances</h2><p>Refine the real-time availability search.</p></div><button type="button" onClick={() => setFilterOpen(false)} aria-label="Close filters"><X /></button></header><div className="filter-section"><h3>Ambulance type</h3><div className="filter-types">{careTypes.map(({ code, name, Icon }) => <button key={code} type="button" className={form.type === code ? 'is-selected' : ''} onClick={() => setForm(current => ({ ...current, type: code }))}><Icon size={20}/><span>{name}</span></button>)}</div></div><div className="filter-section"><h3>Medical facilities</h3><div className="filter-facilities">{['OXYGEN', 'VENTILATOR', 'CARDIAC_MONITOR', 'FIRST_AID', 'STRETCHER', 'DEFIBRILLATOR', 'WHEELCHAIR'].map(value => <label key={value}><input type="checkbox" checked={facilities.includes(value)} onChange={() => setFacilities(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value])}/><span>{value.replaceAll('_', ' ')}</span></label>)}</div></div><div className="filter-section"><h3><Clock3 size={18}/> Search radius</h3><div className="radius-options">{[5, 10, 25, 50].map(value => <button type="button" key={value} className={radiusKm === value ? 'is-selected' : ''} onClick={() => setRadiusKm(value)}>Within {value} km</button>)}</div></div><footer><button type="button" className="filter-clear" onClick={() => { setFacilities([]); setRadiusKm(25); }}>Clear all</button><button type="button" className="booking-search" onClick={(event) => { setFilterOpen(false); onSearch(event); }}>Show results</button></footer></section></div>}
  </section>;
}
