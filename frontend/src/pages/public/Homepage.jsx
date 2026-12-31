import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Activity, Ambulance, ArrowRight, BadgeCheck, BriefcaseMedical, ChevronDown, HeartPulse, MapPin, Menu, Navigation, Phone, Search, ShieldCheck, Stethoscope, Users, Wind, X, Zap } from 'lucide-react';
import ambulanceImage from '../../assets/login/page-ambulance.png';
import brandLogo from '../../images/myambulance-logo.png';
import './Homepage.css';
import HomeHero from '../../components/booking/HomeHero.jsx';
import HomeBookingScreen from '../../components/booking/HomeBookingScreen.jsx';

const ambulanceTypes = [
  { code: 'BLS', name: 'Basic Life Support', description: 'Safe transport with essential first aid and oxygen support.', icon: ShieldCheck },
  { code: 'ALS', name: 'Advanced Life Support', description: 'Advanced monitoring and critical care during transit.', icon: HeartPulse },
  { code: 'ICU', name: 'ICU Ambulance', description: 'Mobile intensive care for critically ill patients.', icon: Activity },
  { code: 'NEONATAL', name: 'Neonatal Ambulance', description: 'Specialized transport built for newborns and infants.', icon: Stethoscope }
];
const steps = [
  { title: 'Enter Location', description: 'Tell us where help is needed.', icon: MapPin },
  { title: 'Choose Ambulance', description: 'Select the right level of care.', icon: Ambulance },
  { title: 'Confirm Booking', description: 'Review details and book instantly.', icon: BadgeCheck },
  { title: 'Track Ambulance', description: 'Follow your driver in real time.', icon: Navigation }
];
const facilities = [
  { code: 'OXYGEN', title: 'Oxygen Supply', description: 'Continuous oxygen when it matters.', icon: Wind },
  { code: 'VENTILATOR', title: 'Ventilator Support', description: 'Advanced respiratory assistance.', icon: Activity },
  { code: 'CARDIAC_MONITOR', title: 'Cardiac Monitor', description: 'Real-time heart monitoring.', icon: HeartPulse },
  { code: 'FIRST_AID', title: 'First Aid Equipment', description: 'Complete emergency care kit.', icon: BriefcaseMedical },
  { code: 'STRETCHER', title: 'Stretcher', description: 'Safe and comfortable transfer.', icon: Users },
  { code: 'DEFIBRILLATOR', title: 'Defibrillator', description: 'Cardiac emergency support.', icon: Zap },
  { code: 'WHEELCHAIR', title: 'Wheelchair', description: 'Mobility support for transfer.', icon: Stethoscope }
];

const SectionHeading = ({ eyebrow, title, description }) => <header className="hp-section-heading">
  <p className="hp-eyebrow">{eyebrow}</p><h2>{title}</h2>{description && <p className="hp-section-description">{description}</p>}
</header>;

const Homepage = ({ findAmbulance = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const initial = new URLSearchParams(location.search);
  const openSearch = (event) => {
    event.preventDefault();
    const params = new URLSearchParams({ pickup: form.pickup, hospital: form.hospital, type: form.type });
    if (pickupCoordinates) { params.set('lat', pickupCoordinates.latitude); params.set('lng', pickupCoordinates.longitude); }
    navigate(`/find-ambulance?${params}`);
  };
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [form, setForm] = useState({ pickup: initial.get('pickup') || '', hospital: initial.get('hospital') || '', type: ['BLS', 'ALS', 'ICU', 'NEONATAL'].includes(initial.get('type')) ? initial.get('type') : 'BLS' });
  const [pickupCoordinates, setPickupCoordinates] = useState(initial.has('lat') && initial.has('lng') && Number.isFinite(Number(initial.get('lat'))) && Number.isFinite(Number(initial.get('lng'))) ? { latitude: Number(initial.get('lat')), longitude: Number(initial.get('lng')) } : null);
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [dropdownHospitals, setDropdownHospitals] = useState([]);
  const [dropdownHospitalState, setDropdownHospitalState] = useState('loading');
  const [hospitals, setHospitals] = useState([]);
  const [hospitalState, setHospitalState] = useState('loading');
  const [searchState, setSearchState] = useState('idle');
  const [ambulances, setAmbulances] = useState([]);
  const [selectedFacilities, setSelectedFacilities] = useState([]);
  const [radiusKm, setRadiusKm] = useState(25);
  const [bookingMessage, setBookingMessage] = useState('');
  const [locationBusy, setLocationBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setDropdownHospitalState('loading');
    api.get('/hospitals', { params: { limit: 100 } })
      .then(({ data }) => { if (active) { setDropdownHospitals(data.data.items || []); setDropdownHospitalState('ready'); } })
      .catch(() => { if (active) setDropdownHospitalState('error'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setHospitalState('loading');
    api.get('/hospitals', { params: { name: hospitalSearch || undefined, limit: 30 } })
      .then(({ data }) => { if (active) { setHospitals(data.data.items || []); setHospitalState('ready'); } })
      .catch(() => { if (active) setHospitalState('error'); });
    return () => { active = false; };
  }, [hospitalSearch]);

  const requestPickupLocation = () => {
    setBookingMessage('');
    if (!navigator.geolocation) { setBookingMessage('Location permission is unavailable in this browser.'); return; }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocationBusy(false);
      setPickupCoordinates({ latitude: coords.latitude, longitude: coords.longitude });
      setForm((current) => ({ ...current, pickup: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` }));
    }, (error) => { setLocationBusy(false); setBookingMessage(error.code === 1 ? 'Location access denied. Tap the map to set your pickup.' : 'Could not get your location. Tap the map or try again.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    if (!pickupCoordinates) { setBookingMessage('Use “Use my location” to provide pickup coordinates before searching.'); return; }
    setBookingMessage('');
    setAmbulances([]);
    setSearchState('loading');
    try {
      const { data } = await api.get('/ambulances/search', { params: {
        latitude: pickupCoordinates.latitude, longitude: pickupCoordinates.longitude,
        category: form.type, facility: selectedFacilities, radiusKm, hospitalId: form.hospital || undefined
      } });
      setAmbulances(data.data.items);
      setSearchState(data.data.items.length ? 'results' : 'empty');
      setBookingMessage('');
    } catch {
      setSearchState('error');
      setBookingMessage('Ambulance search failed. Please try again.');
    }
  };
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    const sectionIds = ['home', 'booking', 'hospitals', 'how-it-works', 'about', 'contact'];
    const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActiveSection(visible.target.id);
    }, { rootMargin: '-20% 0px -65% 0px', threshold: [0, 0.2, 0.5] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const selectType = (typeName) => {
    setForm((current) => ({ ...current, type: typeName }));
    setBookingMessage('');
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const toggleFacility = (facilityName) => {
    setSelectedFacilities((current) => current.includes(facilityName)
      ? current.filter((item) => item !== facilityName)
      : [...current, facilityName]);
  };

  return <div className="homepage">
    {!findAmbulance && <nav className="hp-nav" aria-label="Main navigation">
      <div className="hp-container hp-nav-inner">
        <a className="hp-brand" href="/" aria-label="MyAmbulance home" onClick={closeMenu}><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." /></a>
        <a className="hero-header-call hero-mobile-call" href="tel:108"><Phone size={15}/>Call 108</a>
        <button className="hp-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
        <div className={`hp-nav-links${menuOpen ? ' is-open' : ''}`}>
          <a className={activeSection === 'home' ? 'is-active' : ''} href="/" onClick={closeMenu}>Home</a><a className={activeSection === 'booking' ? 'is-active' : ''} href="/find-ambulance" onClick={closeMenu}>Find Ambulance</a><a className={activeSection === 'hospitals' ? 'is-active' : ''} href="/#hospitals" onClick={closeMenu}>Hospitals</a><a className={activeSection === 'how-it-works' ? 'is-active' : ''} href="/#how-it-works" onClick={closeMenu}>How It Works</a><a className={activeSection === 'about' ? 'is-active' : ''} href="#about" onClick={closeMenu}>About Us</a><a className={activeSection === 'contact' ? 'is-active' : ''} href="#contact" onClick={closeMenu}>Contact</a>
          <Link className="hp-login" to="/login/user" onClick={closeMenu}>Login</Link><Link className="hp-button hp-button-primary hp-signup" to="/register" onClick={closeMenu}>Sign Up</Link><a className="hero-header-call" href="tel:108"><Phone size={16}/>Call 108</a>
        </div>
      </div>
    </nav>}

    <main>
      {findAmbulance ? <HomeBookingScreen form={form} setForm={setForm} pickup={pickupCoordinates} setPickup={setPickupCoordinates} hospitals={dropdownHospitals} hospitalState={dropdownHospitalState} ambulances={ambulances} searchState={searchState} setSearchState={setSearchState} setAmbulances={setAmbulances} message={bookingMessage} setMessage={setBookingMessage} locationBusy={locationBusy} onLocate={requestPickupLocation} onSearch={submitBooking} user={user} facilities={selectedFacilities} setFacilities={setSelectedFacilities} radiusKm={radiusKm} setRadiusKm={setRadiusKm}/> : <HomeHero form={form} setForm={setForm} hospitals={dropdownHospitals} hospitalState={dropdownHospitalState} onSearch={openSearch} onLocate={requestPickupLocation} locationBusy={locationBusy} message={bookingMessage}/>} 

      {!findAmbulance && <>
      <section className="hp-section hp-types" id="ambulance-types"><div className="hp-container"><SectionHeading eyebrow="Ambulance Types" title="Choose the Right Ambulance" description="Choose a supported ambulance category to filter nearby search results." /><div className="hp-type-grid">{ambulanceTypes.map(({ code, name, description, icon: Icon }) => <article className="hp-type-card" key={code}><div className="hp-type-art"><span>{code}</span><Ambulance /><i><Icon /></i></div><div className="hp-type-content"><h3>{name} <small>{code}</small></h3><p>{description}</p><button type="button" onClick={() => selectType(code)} className="hp-button hp-button-outline">Use this type <ArrowRight size={17} /></button></div></article>)}</div></div></section>

      <section className="hp-section hp-how" id="how-it-works"><div className="hp-container"><SectionHeading eyebrow="How It Works" title="Emergency Assistance Made Simple" description="Four quick steps connect you with trusted medical transport."/><div className="hp-steps">{steps.map(({ title, description, icon: Icon }, index) => <article className="hp-step" key={title}><div className="hp-step-icon"><Icon /><b>{String(index + 1).padStart(2, '0')}</b></div>{index < steps.length - 1 && <ArrowRight className="hp-step-arrow" />}<h3>{title}</h3><p>{description}</p></article>)}</div></div></section>

      <section className="hp-section hp-fleet" id="fleet"><div className="hp-container"><SectionHeading eyebrow="Nearby Fleet" title="Find Ambulances Near You" description="Search results use recent recorded locations. Search does not create a booking."/><div className="hp-fleet-panel"><div className="hp-map-unavailable"><Navigation /><h3>Location based search</h3><p>Ambulances without a recent location are not shown as nearby.</p></div><div className="hp-fleet-list">{searchState === 'loading' ? <p role="status">Searching nearby ambulances…</p> : searchState === 'error' ? <p role="alert">Search failed. Please retry from the trip form.</p> : searchState === 'empty' ? <p role="status">No nearby ambulances match these criteria.</p> : ambulances.length ? <div className="hp-search-results">{ambulances.map((ambulance) => <article key={ambulance.id}><h3>{ambulance.category} Ambulance <small>{ambulance.distanceKm} km away</small></h3><p>{ambulance.facilities.join(', ') || 'Standard facilities'}</p><p>{ambulance.hospital?.name} · {ambulance.hospital?.city}</p><small>Location recorded {new Date(ambulance.location.recordedAt).toLocaleTimeString()}</small><div style={{ marginTop: '0.75rem' }}><Link className="hp-button hp-button-primary" to={user?.role === 'PATIENT' ? '/patient/book' : '/login/user'} state={{ pickupDescription: form.pickup, latitude: pickupCoordinates?.latitude, longitude: pickupCoordinates?.longitude, destinationHospitalId: form.hospital, requestedCategory: form.type, requiredFacilities: selectedFacilities, preferredAmbulanceId: ambulance.id }}>{user?.role === 'PATIENT' ? 'Request Ambulance' : 'Sign in to request'} <ArrowRight size={16} /></Link></div></article>)}</div> : <p className="hp-empty-fleet">Run a search to see available nearby ambulances.</p>}</div></div></div></section>

      <section className="hp-section hp-facilities"><div className="hp-container"><SectionHeading eyebrow="Medical Facilities" title="Medical Support When It Matters Most" description="Select supported equipment to filter nearby ambulance results."/><div className="hp-facility-grid">{facilities.map(({ code, title, description, icon: Icon }) => <button type="button" aria-pressed={selectedFacilities.includes(code)} className={`hp-facility-card${selectedFacilities.includes(code) ? ' is-selected' : ''}`} onClick={() => toggleFacility(code)} key={code}><span><Icon /></span><h3>{title}</h3><p>{description}</p></button>)}</div></div></section>

      <section className="hp-section hp-team" id="about"><div className="hp-container hp-team-layout"><div className="hp-team-copy"><p className="hp-eyebrow">Care when you need it</p><h2>From pickup to hospital,<br/><em>we stay with you.</em></h2><p>Choose an ambulance category above and continue to a secure booking when you are ready.</p></div></div></section>

      <section className="hp-section hp-hospitals" id="hospitals"><div className="hp-container"><div className="hp-hospital-heading"><div><p className="hp-eyebrow">Hospital Network</p><h2>Hospital Directory</h2><p>Approved, active hospitals available in the public directory.</p></div><label className="hp-hospital-search"><Search /><input value={hospitalSearch} onChange={(event) => setHospitalSearch(event.target.value)} placeholder="Search hospitals" aria-label="Search hospitals" /></label></div><div className="hp-hospital-layout"><div className="hp-hospital-results">{hospitalState === 'loading' ? <p role="status">Loading hospitals…</p> : hospitalState === 'error' ? <p role="alert">Hospital directory could not be loaded.</p> : hospitals.length ? hospitals.map((hospital) => <article className="hp-hospital-card" key={hospital.id}><i/><h3>{hospital.name}</h3><p>{hospital.address}</p><p>{hospital.city}, {hospital.state} {hospital.postalCode}</p><a href={`tel:${hospital.contactPhone}`}>{hospital.contactPhone}</a><button type="button" className="hp-button hp-button-outline" onClick={() => setForm((current) => ({ ...current, hospital: hospital.id }))}>{form.hospital === hospital.id ? 'Selected' : 'Select hospital'}</button></article>) : <p className="hp-no-data">No hospitals match this search.</p>}</div><aside className="hp-why"><p className="hp-eyebrow">Ready when you are</p><h3>Search hospitals, then book</h3><p className="hp-no-data">Select a hospital in the booking form to carry it into your ambulance search.</p><div className="hp-why-image"><img src={ambulanceImage} alt="Ambulance outside a hospital"/><b>MyAmbulance Pune</b></div></aside></div></div></section>

      <section className="hp-emergency-cta" id="contact"><div className="hp-container hp-cta-inner"><div><p className="hp-eyebrow">Booking service</p><h2>Need an ambulance?</h2><p>Search nearby inventory here, then sign in to confirm a secure booking.</p></div><HeartPulse className="hp-cta-heart"/><div className="hp-cta-actions"><a className="hp-button hp-button-primary" href="#booking">Enter trip details</a><Link className="hp-button hp-button-outline" to="/login/user">Sign in to book <ArrowRight size={18}/></Link></div><img src={ambulanceImage} alt="Ambulance outside a medical facility"/></div></section>
      </>}
    </main>

    {!findAmbulance && <footer className="hp-footer"><div className="hp-container"><div className="hp-footer-grid"><div className="hp-footer-brand"><a className="hp-brand hp-brand-footer" href="/"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." /></a><h3>MyAmbulance</h3><p>Search verified hospitals and nearby ambulance inventory, then confirm your booking after signing in.</p></div><FooterLinks title="Quick Links" links={[["Home", "#home"], ["Find Ambulance", "#booking"], ["Hospitals", "#hospitals"], ["About Us", "#about"], ["Contact", "#contact"]]} /><FooterLinks title="Our Services" links={ambulanceTypes.map((type) => [type.name, '#ambulance-types'])}/><div className="hp-footer-links"><h3>Service status</h3><span>Hospital directory connected</span><span>Ambulance search connected</span><span>Booking available after sign in</span></div></div><div className="hp-footer-bottom"><span>© 2026 MyAmbulance. All rights reserved.</span><span>Built with care for every journey.</span></div></div></footer>}
  </div>;
};

const FooterLinks = ({ title, links }) => <div className="hp-footer-links"><h3>{title}</h3>{links.map(([label, href]) => <a key={label} href={href}>{label}</a>)}</div>;

export default Homepage;
