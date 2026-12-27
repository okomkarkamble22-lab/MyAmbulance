import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Activity, Ambulance, ArrowRight, BadgeCheck, BriefcaseMedical, ChevronDown, HeartPulse, MapPin, Menu, Navigation, Phone, Search, ShieldCheck, Stethoscope, Users, Wind, X, Zap } from 'lucide-react';
import ambulanceImage from '../../assets/login/page-ambulance.png';
import brandLogo from '../../images/myambulance-logo.png';
import './Homepage.css';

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

const Homepage = () => {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [form, setForm] = useState({ pickup: '', hospital: '', type: 'BLS' });
  const [pickupCoordinates, setPickupCoordinates] = useState(null);
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [dropdownHospitals, setDropdownHospitals] = useState([]);
  const [dropdownHospitalState, setDropdownHospitalState] = useState('loading');
  const [hospitals, setHospitals] = useState([]);
  const [hospitalState, setHospitalState] = useState('loading');
  const [searchState, setSearchState] = useState('idle');
  const [ambulances, setAmbulances] = useState([]);
  const [selectedFacilities, setSelectedFacilities] = useState([]);
  const [bookingMessage, setBookingMessage] = useState('');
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
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setPickupCoordinates({ latitude: coords.latitude, longitude: coords.longitude });
      setForm((current) => ({ ...current, pickup: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` }));
    }, () => setBookingMessage('Location access was denied or unavailable. Allow location access and try again.'), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    if (!pickupCoordinates) { setBookingMessage('Use “Use my location” to provide pickup coordinates before searching.'); return; }
    setSearchState('loading');
    try {
      const { data } = await api.get('/ambulances/search', { params: {
        latitude: pickupCoordinates.latitude, longitude: pickupCoordinates.longitude,
        category: form.type, facility: selectedFacilities, hospitalId: form.hospital || undefined
      } });
      setAmbulances(data.data.items);
      setSearchState(data.data.items.length ? 'results' : 'empty');
      setBookingMessage('Search results only. No booking has been created.');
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
    <nav className="hp-nav" aria-label="Main navigation">
      <div className="hp-container hp-nav-inner">
        <a className="hp-brand" href="#home" aria-label="MyAmbulance home" onClick={closeMenu}><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." /></a>
        <button className="hp-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
        <div className={`hp-nav-links${menuOpen ? ' is-open' : ''}`}>
          <a className={activeSection === 'home' ? 'is-active' : ''} href="#home" onClick={closeMenu}>Home</a><a className={activeSection === 'booking' ? 'is-active' : ''} href="#booking" onClick={closeMenu}>Find Ambulance</a><a className={activeSection === 'hospitals' ? 'is-active' : ''} href="#hospitals" onClick={closeMenu}>Hospitals</a><a className={activeSection === 'how-it-works' ? 'is-active' : ''} href="#how-it-works" onClick={closeMenu}>How It Works</a><a className={activeSection === 'about' ? 'is-active' : ''} href="#about" onClick={closeMenu}>About Us</a><a className={activeSection === 'contact' ? 'is-active' : ''} href="#contact" onClick={closeMenu}>Contact</a>
          <Link className="hp-login" to="/login/user" onClick={closeMenu}>Login</Link><Link className="hp-button hp-button-primary hp-signup" to="/register" onClick={closeMenu}>Sign Up</Link><a className="hp-button hp-button-orange hp-emergency" href="#booking" onClick={closeMenu}>Enter Trip Details <Phone size={17} fill="currentColor" /></a>
        </div>
      </div>
    </nav>

    <main>
      <section className="hp-hero" id="home">
        <div className="hp-container hp-hero-grid">
          <div className="hp-hero-copy">
            <div className="hp-hero-kicker"><ShieldCheck size={20} />Trusted. Fast. Reliable.</div>
            <h1>Emergency? Help Is<br />Just <em>One Click</em> <span>Away.</span><i className="hp-hero-spark" aria-hidden="true">⌁</i></h1>
            <p className="hp-hero-description">Find nearby ambulances, choose the right medical facilities,<br className="hp-desktop-break" /> and get connected with emergency transportation instantly.</p>
            <form className="hp-hero-search" onSubmit={submitBooking} aria-label="Find an ambulance">
              <button type="button" className="hp-hero-search-field" onClick={requestPickupLocation}>
                <MapPin size={23} /><span>{form.pickup || 'Enter a pickup location'}</span><ChevronDown size={18} />
              </button>
              <span className="hp-hero-search-divider" aria-hidden="true" />
              <label className="hp-hero-search-field hp-hero-search-select">
                <BriefcaseMedical size={23} /><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} aria-label="Choose a care level">{ambulanceTypes.map((type) => <option value={type.code} key={type.code}>{type.name}</option>)}</select><ChevronDown size={18} />
              </label>
              <button className="hp-button hp-button-primary hp-hero-find" type="submit"><Search size={23} />Find Ambulance</button>
            </form>
            {bookingMessage && <p className="hp-hero-feedback" role="status">{bookingMessage}</p>}
            <div className="hp-trust-row"><span><Zap /> <b>Fast Booking</b><small>in Seconds</small></span><i aria-hidden="true" /><span><ShieldCheck /><b>Trusted Partners</b><small>&amp; Verified Services</small></span><i aria-hidden="true" /><span><BadgeCheck /><b>24/7 Support</b><small>Always Here</small></span></div>
            <div className="hp-hero-stats"><span><Users size={31} /><b>50K+<small>Happy Users</small></b></span><i aria-hidden="true" /><span><span className="hp-star">★</span><b>4.7/5<small>User Rating</small></b></span></div>
          </div>
          <div className="hp-hero-visual"><div className="hp-hero-pin"><MapPin size={42} fill="currentColor" /></div><div className="hp-hero-route" aria-hidden="true" /><img src={ambulanceImage} alt="Ambulance outside a medical facility" /></div>
        </div>
        <div className="hp-container hp-booking-wrap" id="booking"><div className="hp-booking-tab"><Ambulance size={19} />Book Your Ambulance</div>
          <form className="hp-booking" onSubmit={submitBooking}>
            <label><span><MapPin />Pickup Location</span><input readOnly value={form.pickup} placeholder="Use your location to search" /><button type="button" className="hp-button hp-button-outline" onClick={requestPickupLocation}>Use my location</button></label>
            <label><span><BriefcaseMedical />Destination Hospital</span><select value={form.hospital} onChange={(event) => setForm({ ...form, hospital: event.target.value })}><option value="">{dropdownHospitalState === 'loading' ? 'Loading hospitals…' : dropdownHospitalState === 'error' ? 'Unable to load hospitals' : dropdownHospitals.length ? 'Select an approved hospital (optional)' : 'No approved hospitals available'}</option>{dropdownHospitals.map((hospital) => <option key={hospital.id} value={hospital.id}>{hospital.name} · {hospital.city}</option>)}</select></label>
            <label><span><Ambulance />Ambulance Type</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>{ambulanceTypes.map((type) => <option value={type.code} key={type.code}>{type.name}</option>)}</select></label>
            <div className="hp-selected-criteria"><span>Medical facility preferences</span>{selectedFacilities.length ? <div>{selectedFacilities.map((item) => <button key={item} type="button" onClick={() => toggleFacility(item)} aria-label={`Remove ${item} preference`}>{item} <X size={14} /></button>)}<button type="button" onClick={() => setSelectedFacilities([])}>Clear all</button></div> : <small>Select any facilities below to add preferences.</small>}<small>Search results are live. Sign in to confirm a booking.</small></div>
            <button className="hp-button hp-button-primary hp-find-button" type="submit">Search Ambulances <ArrowRight size={19} /></button>
            {bookingMessage && <p className="hp-form-feedback" role="status">{bookingMessage}</p>}
            {searchState === 'loading' && <p className="hp-form-feedback" role="status">Searching nearby ambulances…</p>}
          </form>
        </div>
      </section>

      <section className="hp-section hp-types" id="ambulance-types"><div className="hp-container"><SectionHeading eyebrow="Ambulance Types" title="Choose the Right Ambulance" description="Choose a supported ambulance category to filter nearby search results." /><div className="hp-type-grid">{ambulanceTypes.map(({ code, name, description, icon: Icon }) => <article className="hp-type-card" key={code}><div className="hp-type-art"><span>{code}</span><Ambulance /><i><Icon /></i></div><div className="hp-type-content"><h3>{name} <small>{code}</small></h3><p>{description}</p><button type="button" onClick={() => selectType(code)} className="hp-button hp-button-outline">Use this type <ArrowRight size={17} /></button></div></article>)}</div></div></section>

      <section className="hp-section hp-how" id="how-it-works"><div className="hp-container"><SectionHeading eyebrow="How It Works" title="Emergency Assistance Made Simple" description="Four quick steps connect you with trusted medical transport."/><div className="hp-steps">{steps.map(({ title, description, icon: Icon }, index) => <article className="hp-step" key={title}><div className="hp-step-icon"><Icon /><b>{String(index + 1).padStart(2, '0')}</b></div>{index < steps.length - 1 && <ArrowRight className="hp-step-arrow" />}<h3>{title}</h3><p>{description}</p></article>)}</div></div></section>

      <section className="hp-section hp-fleet" id="fleet"><div className="hp-container"><SectionHeading eyebrow="Nearby Fleet" title="Find Ambulances Near You" description="Search results use recent recorded locations. Search does not create a booking."/><div className="hp-fleet-panel"><div className="hp-map-unavailable"><Navigation /><h3>Location based search</h3><p>Ambulances without a recent location are not shown as nearby.</p></div><div className="hp-fleet-list">{searchState === 'loading' ? <p role="status">Searching nearby ambulances…</p> : searchState === 'error' ? <p role="alert">Search failed. Please retry from the trip form.</p> : searchState === 'empty' ? <p role="status">No nearby ambulances match these criteria.</p> : ambulances.length ? <div className="hp-search-results">{ambulances.map((ambulance) => <article key={ambulance.id}><h3>{ambulance.category} Ambulance <small>{ambulance.distanceKm} km away</small></h3><p>{ambulance.facilities.join(', ') || 'Standard facilities'}</p><p>{ambulance.hospital?.name} · {ambulance.hospital?.city}</p><small>Location recorded {new Date(ambulance.location.recordedAt).toLocaleTimeString()}</small><div style={{ marginTop: '0.75rem' }}><Link className="hp-button hp-button-primary" to={user?.role === 'PATIENT' ? '/patient/book' : '/login/user'} state={{ pickupDescription: form.pickup, latitude: pickupCoordinates?.latitude, longitude: pickupCoordinates?.longitude, destinationHospitalId: form.hospital, requestedCategory: form.type, requiredFacilities: selectedFacilities, preferredAmbulanceId: ambulance.id }}>{user?.role === 'PATIENT' ? 'Request Ambulance' : 'Sign in to request'} <ArrowRight size={16} /></Link></div></article>)}</div> : <p className="hp-empty-fleet">Run a search to see available nearby ambulances.</p>}</div></div></div></section>

      <section className="hp-section hp-facilities"><div className="hp-container"><SectionHeading eyebrow="Medical Facilities" title="Medical Support When It Matters Most" description="Select supported equipment to filter nearby ambulance results."/><div className="hp-facility-grid">{facilities.map(({ code, title, description, icon: Icon }) => <button type="button" aria-pressed={selectedFacilities.includes(code)} className={`hp-facility-card${selectedFacilities.includes(code) ? ' is-selected' : ''}`} onClick={() => toggleFacility(code)} key={code}><span><Icon /></span><h3>{title}</h3><p>{description}</p></button>)}</div></div></section>

      <section className="hp-section hp-team" id="about"><div className="hp-container hp-team-layout"><div className="hp-team-copy"><p className="hp-eyebrow">Our Care Team</p><h2>Trained Professionals.<br/><em>Better Patient Care.</em></h2><p>Care team profiles will be shown here when a public, privacy-safe directory is available.</p></div><div className="hp-team-cards hp-data-note"><Stethoscope /><p>No public care-team directory is connected.</p></div></div></section>

      <section className="hp-section hp-hospitals" id="hospitals"><div className="hp-container"><div className="hp-hospital-heading"><div><p className="hp-eyebrow">Hospital Network</p><h2>Hospital Directory</h2><p>Approved, active hospitals available in the public directory.</p></div><label className="hp-hospital-search"><Search /><input value={hospitalSearch} onChange={(event) => setHospitalSearch(event.target.value)} placeholder="Search hospitals" aria-label="Search hospitals" /></label></div><div className="hp-hospital-layout"><div className="hp-hospital-results">{hospitalState === 'loading' ? <p role="status">Loading hospitals…</p> : hospitalState === 'error' ? <p role="alert">Hospital directory could not be loaded.</p> : hospitals.length ? hospitals.map((hospital) => <article className="hp-hospital-card" key={hospital.id}><i/><h3>{hospital.name}</h3><p>{hospital.address}</p><p>{hospital.city}, {hospital.state} {hospital.postalCode}</p><a href={`tel:${hospital.contactPhone}`}>{hospital.contactPhone}</a><button type="button" className="hp-button hp-button-outline" onClick={() => setForm((current) => ({ ...current, hospital: hospital.id }))}>{form.hospital === hospital.id ? 'Selected' : 'Select hospital'}</button></article>) : <p className="hp-no-data">No hospitals match this search.</p>}</div><aside className="hp-why"><p className="hp-eyebrow">Service status</p><h3>Search before booking</h3><p className="hp-no-data">Nearby results show available inventory with a recent recorded location. Booking is not connected on this page.</p><div className="hp-why-image"><img src={ambulanceImage} alt="Ambulance outside a hospital"/><b>Service information</b></div></aside></div></div></section>

      <section className="hp-emergency-cta" id="contact"><div className="hp-container hp-cta-inner"><div><p className="hp-eyebrow">Booking service</p><h2>Need an ambulance?</h2><p>Search nearby inventory here, then sign in to confirm a secure booking.</p></div><HeartPulse className="hp-cta-heart"/><div className="hp-cta-actions"><a className="hp-button hp-button-primary" href="#booking">Enter trip details</a><Link className="hp-button hp-button-outline" to="/login/user">Sign in to book <ArrowRight size={18}/></Link></div><img src={ambulanceImage} alt="Ambulance outside a medical facility"/></div></section>
    </main>

    <footer className="hp-footer"><div className="hp-container"><div className="hp-footer-grid"><div className="hp-footer-brand"><a className="hp-brand hp-brand-footer" href="#home"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." /></a><h3>MyAmbulance</h3><p>Search verified hospitals and nearby ambulance inventory, then confirm your booking after signing in.</p></div><FooterLinks title="Quick Links" links={[["Home", "#home"], ["Find Ambulance", "#booking"], ["Hospitals", "#hospitals"], ["About Us", "#about"], ["Contact", "#contact"]]} /><FooterLinks title="Our Services" links={ambulanceTypes.map((type) => [type.name, '#ambulance-types'])}/><div className="hp-footer-links"><h3>Service status</h3><span>Hospital directory connected</span><span>Ambulance search connected</span><span>Booking available after sign in</span></div></div><div className="hp-footer-bottom"><span>© 2026 MyAmbulance. All rights reserved.</span><span>Built with care for every journey.</span></div></div></footer>
  </div>;
};

const FooterLinks = ({ title, links }) => <div className="hp-footer-links"><h3>{title}</h3>{links.map(([label, href]) => <a key={label} href={href}>{label}</a>)}</div>;

export default Homepage;
