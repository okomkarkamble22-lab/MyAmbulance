import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, HeartPulse, ShieldCheck, Stethoscope } from 'lucide-react';
import api from '../../services/api.js';
import { createBooking } from '../../services/booking.js';
import { useAuth } from '../../context/AuthContext.jsx';
import blsAmbulanceImage from '../../assets/ambulances/bls.jpg';
import alsAmbulanceImage from '../../assets/ambulances/als.jpg';
import icuAmbulanceImage from '../../assets/ambulances/icu.jpg';
import neonatalAmbulanceImage from '../../assets/ambulances/neonatal.jpg';
import './Homepage.css';
import HomeHero from '../../components/booking/HomeHero.jsx';
import HomeBookingScreen from '../../components/booking/HomeBookingScreen.jsx';

const ambulanceTypes = [
  { code: 'BLS', name: 'Basic Life Support', description: 'Safe transport with essential first aid and oxygen support.', icon: ShieldCheck, image: blsAmbulanceImage },
  { code: 'ALS', name: 'Advanced Life Support', description: 'Advanced monitoring and critical care during transit.', icon: HeartPulse, image: alsAmbulanceImage },
  { code: 'ICU', name: 'ICU Ambulance', description: 'Mobile intensive care for critically ill patients.', icon: Activity, image: icuAmbulanceImage },
  { code: 'NEONATAL', name: 'Neonatal Ambulance', description: 'Specialized transport built for newborns and infants.', icon: Stethoscope, image: neonatalAmbulanceImage }
];

const Homepage = ({ findAmbulance = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const initial = new URLSearchParams(location.search);
  const { user } = useAuth();
  const [form, setForm] = useState({ pickup: initial.get('pickup') || '', hospital: initial.get('hospital') || '', type: ['BLS', 'ALS', 'ICU', 'NEONATAL'].includes(initial.get('type')) ? initial.get('type') : 'BLS' });
  const [pickupCoordinates, setPickupCoordinates] = useState(initial.has('lat') && initial.has('lng') ? { latitude: Number(initial.get('lat')), longitude: Number(initial.get('lng')) } : null);
  const [dropdownHospitals, setDropdownHospitals] = useState([]);
  const [dropdownHospitalState, setDropdownHospitalState] = useState('loading');
  const [searchState, setSearchState] = useState('idle');
  const [ambulances, setAmbulances] = useState([]);
  const [selectedFacilities, setSelectedFacilities] = useState([]);
  const [radiusKm, setRadiusKm] = useState(25);
  const [bookingMessage, setBookingMessage] = useState('');
  const [locationBusy, setLocationBusy] = useState(false);
  const [searchingPopup, setSearchingPopup] = useState(false);
  const locationAttempted = useRef(false);
  const bookingRequested = useRef(false);

  useEffect(() => {
    let active = true;
    api.get('/hospitals', { params: { limit: 100 } })
      .then(({ data }) => { if (active) { setDropdownHospitals(data.data.items || []); setDropdownHospitalState('ready'); } })
      .catch(() => { if (active) setDropdownHospitalState('error'); });
    return () => { active = false; };
  }, []);

  const openSearch = (event) => {
    event.preventDefault();
    const params = new URLSearchParams({ pickup: form.pickup, hospital: form.hospital, type: form.type });
    if (pickupCoordinates) { params.set('lat', pickupCoordinates.latitude); params.set('lng', pickupCoordinates.longitude); }
    navigate(`/find-ambulance?${params}`);
  };

  const requestPickupLocation = () => {
    if (locationBusy) return;
    locationAttempted.current = true;
    setBookingMessage('');
    if (!navigator.geolocation) { setBookingMessage('Location permission is unavailable in this browser.'); return; }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocationBusy(false);
      const nextCoordinates = { latitude: coords.latitude, longitude: coords.longitude };
      setPickupCoordinates(nextCoordinates);
      setForm((current) => ({ ...current, pickup: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` }));
      if (findAmbulance) void submitBooking(null, nextCoordinates);
    }, (error) => { setLocationBusy(false); setBookingMessage(error.code === 1 ? 'Location access denied. Tap the map to set your pickup.' : 'Could not get your location. Tap the map or try again.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  };

  const submitBooking = async (event, requestedCoordinates = pickupCoordinates) => {
    event?.preventDefault();
    if (event) bookingRequested.current = false;
    if (!requestedCoordinates) { setBookingMessage('Location access is required to find nearby ambulances.'); return; }
    setBookingMessage(''); setAmbulances([]); setSearchState('loading'); setSearchingPopup(true);
    try {
      const { data } = await api.get('/ambulances/search', { params: { latitude: requestedCoordinates.latitude, longitude: requestedCoordinates.longitude, category: form.type, facility: selectedFacilities, radiusKm } });
      const availableAmbulances = data.data.items || [];
      setAmbulances(availableAmbulances); setSearchState(availableAmbulances.length ? 'results' : 'empty');
      if (availableAmbulances.length && user?.role === 'PATIENT' && form.hospital) {
        bookingRequested.current = true;
        const key = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
        const bookingResponse = await createBooking({ ambulanceId: availableAmbulances[0].id, destinationHospitalId: form.hospital, pickup: { description: form.pickup.trim() || `Current location (${requestedCoordinates.latitude.toFixed(5)}, ${requestedCoordinates.longitude.toFixed(5)})`, latitude: requestedCoordinates.latitude, longitude: requestedCoordinates.longitude }, requestedCategory: form.type, requiredFacilities: selectedFacilities }, key);
        navigate(`/patient/ride/${bookingResponse.data.data.booking.id}`, { state: { justRequested: true } });
        return;
      }
      if (availableAmbulances.length && !form.hospital) setBookingMessage('Choose a destination hospital to send the request to an available Driver.');
    } catch (requestError) {
      setSearchState('error');
      setBookingMessage(requestError.response?.data?.message || requestError.userMessage || 'Ambulance search failed. Please try again.');
    } finally { setSearchingPopup(false); }
  };

  useEffect(() => {
    if (findAmbulance && !pickupCoordinates && !locationAttempted.current) requestPickupLocation();
  }, [findAmbulance, pickupCoordinates]);
  useEffect(() => {
    if (findAmbulance && user?.role === 'PATIENT' && pickupCoordinates && form.hospital && !bookingRequested.current && !searchingPopup) void submitBooking(null, pickupCoordinates);
  }, [findAmbulance, user?.role, pickupCoordinates, form.hospital]);

  const selectType = (typeName) => {
    setForm((current) => ({ ...current, type: typeName }));
    setBookingMessage('');
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return <div className="homepage">
    <main>
      {findAmbulance ? <HomeBookingScreen form={form} setForm={setForm} pickup={pickupCoordinates} setPickup={setPickupCoordinates} hospitals={dropdownHospitals} hospitalState={dropdownHospitalState} ambulances={ambulances} searchState={searchState} setSearchState={setSearchState} setAmbulances={setAmbulances} message={bookingMessage} setMessage={setBookingMessage} locationBusy={locationBusy} onLocate={requestPickupLocation} onSearch={submitBooking} user={user} facilities={selectedFacilities} setFacilities={setSelectedFacilities} radiusKm={radiusKm} setRadiusKm={setRadiusKm}/> : <HomeHero form={form} setForm={setForm} hospitals={dropdownHospitals} hospitalState={dropdownHospitalState} onSearch={openSearch} onLocate={requestPickupLocation} locationBusy={locationBusy} message={bookingMessage}/>} 
      {findAmbulance && searchingPopup && <div className="finding-drivers-popup" role="status" aria-live="polite"><div className="finding-drivers-card"><span className="finding-drivers-spinner"/><h2>Finding available Drivers near you</h2><p>We are checking nearby ambulances and sending your request to an active Driver.</p></div></div>}
      {!findAmbulance && <section className="hp-section hp-types" id="ambulance-types"><div className="hp-container"><header className="hp-section-heading"><p className="hp-eyebrow">Ambulance Types</p><h2>Choose the Right Ambulance</h2><p className="hp-section-description">Choose a supported ambulance category to filter nearby search results.</p></header><div className="hp-type-grid">{ambulanceTypes.map(({ code, name, description, icon: Icon, image }) => <article className="hp-type-card" key={code}><div className="hp-type-art"><span>{code}</span><img src={image} alt={`${name} ambulance`} loading="lazy" /><i><Icon /></i></div><div className="hp-type-content"><h3>{name} <small>{code}</small></h3><p>{description}</p><button type="button" onClick={() => selectType(code)} className="hp-button hp-button-outline">Use this type <ArrowRight size={17} /></button></div></article>)}</div></div></section>}
    </main>
  </div>;
};

export default Homepage;
