import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Ambulance, ArrowRight, BadgeCheck, BriefcaseMedical, HeartPulse, MapPin, Menu, Navigation, Phone, Search, ShieldCheck, Stethoscope, Users, Wind, X, Zap } from 'lucide-react';
import ambulanceImage from '../../assets/login/page-ambulance.png';
import brandEmblem from '../../assets/login/brand-emblem.png';
import './Homepage.css';

const ambulanceTypes = [
  { code: 'BLS', name: 'Basic Life Support', description: 'Safe transport with essential first aid and oxygen support.', icon: ShieldCheck },
  { code: 'ALS', name: 'Advanced Life Support', description: 'Advanced monitoring and critical care during transit.', icon: HeartPulse },
  { code: 'ICU', name: 'ICU Ambulance', description: 'Mobile intensive care for critically ill patients.', icon: Activity },
  { code: 'NICU', name: 'Neonatal Ambulance', description: 'Specialized transport built for newborns and infants.', icon: Stethoscope }
];
const steps = [
  { title: 'Enter Location', description: 'Tell us where help is needed.', icon: MapPin },
  { title: 'Choose Ambulance', description: 'Select the right level of care.', icon: Ambulance },
  { title: 'Confirm Booking', description: 'Review details and book instantly.', icon: BadgeCheck },
  { title: 'Track Ambulance', description: 'Follow your driver in real time.', icon: Navigation }
];
const facilities = [
  { title: 'Oxygen Supply', description: 'Continuous oxygen when it matters.', icon: Wind },
  { title: 'Ventilator Support', description: 'Advanced respiratory assistance.', icon: Activity },
  { title: 'Cardiac Monitor', description: 'Real-time heart monitoring.', icon: HeartPulse },
  { title: 'First Aid Equipment', description: 'Complete emergency care kit.', icon: BriefcaseMedical },
  { title: 'Stretcher', description: 'Safe and comfortable transfer.', icon: Users },
  { title: 'Suction Machine', description: 'Clear airway support equipment.', icon: Zap },
  { title: 'Emergency Medicines', description: 'Essential lifesaving medicines.', icon: Stethoscope }
];

const SectionHeading = ({ eyebrow, title, description }) => <header className="hp-section-heading">
  <p className="hp-eyebrow">{eyebrow}</p><h2>{title}</h2>{description && <p className="hp-section-description">{description}</p>}
</header>;

const Homepage = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [form, setForm] = useState({ pickup: '', hospital: '', type: 'Basic Life Support' });
  const [selectedFacilities, setSelectedFacilities] = useState([]);
  const [bookingMessage, setBookingMessage] = useState('');
  const submitBooking = (event) => {
    event.preventDefault();
    setBookingMessage('Ambulance search is unavailable because this project has no ambulance search API yet. Your details have not been submitted.');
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
        <a className="hp-brand" href="#home" aria-label="MyAmbulance home" onClick={closeMenu}><img src={brandEmblem} alt="" /><span>My<strong>Ambulance</strong></span></a>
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
            <p className="hp-hero-kicker">Your trusted ambulance booking platform</p>
            <h1>Emergency? Help Is<br />Just <em>One Click Away.</em></h1>
            <p className="hp-hero-description">Find nearby ambulances, choose the right medical facilities, and get connected with emergency transportation when every second matters.</p>
            <div className="hp-hero-actions"><a className="hp-button hp-button-primary" href="#booking">Book an Ambulance <ArrowRight size={19} /></a><a className="hp-button hp-button-outline" href="#ambulance-types">Explore Services</a></div>
            <div className="hp-trust-row"><span><MapPin />Enter a pickup location</span><span><Ambulance />Choose a care level</span><span><BriefcaseMedical />Set care preferences</span></div>
          </div>
          <div className="hp-hero-visual"><img src={ambulanceImage} alt="Ambulance outside a medical facility" /></div>
        </div>
        <div className="hp-container hp-booking-wrap" id="booking"><div className="hp-booking-tab"><Ambulance size={19} />Book Your Ambulance</div>
          <form className="hp-booking" onSubmit={submitBooking}>
            <label><span><MapPin />Pickup Location</span><input required value={form.pickup} onChange={(event) => setForm({ ...form, pickup: event.target.value })} placeholder="Enter location..." autoComplete="street-address" /></label>
            <label><span><BriefcaseMedical />Destination Hospital</span><select required disabled value={form.hospital} onChange={(event) => setForm({ ...form, hospital: event.target.value })}><option value="" disabled>Hospital directory unavailable</option></select></label>
            <label><span><Ambulance />Ambulance Type</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>{ambulanceTypes.map((type) => <option key={type.code}>{type.name}</option>)}</select></label>
            <div className="hp-selected-criteria"><span>Medical facility preferences</span>{selectedFacilities.length ? <div>{selectedFacilities.map((item) => <button key={item} type="button" onClick={() => toggleFacility(item)} aria-label={`Remove ${item} preference`}>{item} <X size={14} /></button>)}<button type="button" onClick={() => setSelectedFacilities([])}>Clear all</button></div> : <small>Select any facilities below to add preferences.</small>}<small>Preferences stay on this page; no search API is connected.</small></div>
            <button className="hp-button hp-button-primary hp-find-button" type="submit">Search Ambulances <ArrowRight size={19} /></button>
            {bookingMessage && <p className="hp-form-feedback" role="status">{bookingMessage}</p>}
          </form>
        </div>
      </section>

      <section className="hp-section hp-types" id="ambulance-types"><div className="hp-container"><SectionHeading eyebrow="Ambulance Types" title="Choose the Right Ambulance" description="Choose a page preset to fill the trip form. The backend has no ambulance catalog yet, so these categories are not verified against its data." /><div className="hp-type-grid">{ambulanceTypes.map(({ code, name, description, icon: Icon }) => <article className="hp-type-card" key={code}><div className="hp-type-art"><span>{code}</span><Ambulance /><i><Icon /></i></div><div className="hp-type-content"><h3>{name} <small>{code}</small></h3><p>{description}</p><button type="button" onClick={() => selectType(name)} className="hp-button hp-button-outline">Use this type <ArrowRight size={17} /></button></div></article>)}</div></div></section>

      <section className="hp-section hp-how" id="how-it-works"><div className="hp-container"><SectionHeading eyebrow="How It Works" title="Emergency Assistance Made Simple" description="Four quick steps connect you with trusted medical transport."/><div className="hp-steps">{steps.map(({ title, description, icon: Icon }, index) => <article className="hp-step" key={title}><div className="hp-step-icon"><Icon /><b>{String(index + 1).padStart(2, '0')}</b></div>{index < steps.length - 1 && <ArrowRight className="hp-step-arrow" />}<h3>{title}</h3><p>{description}</p></article>)}</div></div></section>

      <section className="hp-section hp-fleet" id="fleet"><div className="hp-container"><SectionHeading eyebrow="Nearby Fleet" title="Find Ambulances Near You" description="Fleet availability and live locations will appear here when the ambulance service is connected."/><div className="hp-fleet-panel"><div className="hp-map-unavailable"><Navigation /><h3>Live location map unavailable</h3><p>No ambulance location service is connected.</p></div><div className="hp-fleet-list"><div className="hp-empty-fleet"><Ambulance /><h3>Fleet data unavailable</h3><p>The backend does not currently provide public ambulance availability.</p><a className="hp-button hp-button-outline" href="#booking">Enter trip details <ArrowRight size={17} /></a></div></div></div><a className="hp-button hp-button-outline hp-view-all" href="#booking">Enter trip details <ArrowRight size={18} /></a></div></section>

      <section className="hp-section hp-facilities"><div className="hp-container"><SectionHeading eyebrow="Medical Facilities" title="Medical Support When It Matters Most" description="These are local preferences only. The ambulance schema is not implemented, so supported equipment options are not yet known."/><div className="hp-facility-grid">{facilities.map(({ title, description, icon: Icon }) => <button type="button" aria-pressed={selectedFacilities.includes(title)} className={`hp-facility-card${selectedFacilities.includes(title) ? ' is-selected' : ''}`} onClick={() => toggleFacility(title)} key={title}><span><Icon /></span><h3>{title}</h3><p>{description}</p></button>)}</div></div></section>

      <section className="hp-section hp-team" id="about"><div className="hp-container hp-team-layout"><div className="hp-team-copy"><p className="hp-eyebrow">Our Care Team</p><h2>Trained Professionals.<br/><em>Better Patient Care.</em></h2><p>Care team profiles will be shown here when a public, privacy-safe directory is available.</p></div><div className="hp-team-cards hp-data-note"><Stethoscope /><p>No public care-team directory is connected.</p></div></div></section>

      <section className="hp-section hp-hospitals" id="hospitals"><div className="hp-container"><div className="hp-hospital-heading"><div><p className="hp-eyebrow">Hospital Network</p><h2>Hospital Directory</h2><p>Hospital details will appear when the backend directory is available.</p></div><label className="hp-hospital-search"><Search /><input disabled value="" placeholder="Directory unavailable" aria-label="Hospital search unavailable" /></label></div><div className="hp-hospital-layout"><div className="hp-hospital-results"><p className="hp-no-data">No public hospital listing API is connected.</p></div><aside className="hp-why"><p className="hp-eyebrow">Service status</p><h3>Online booking is not connected</h3><p className="hp-no-data">The current backend does not provide public hospital, ambulance search, or booking endpoints.</p><div className="hp-why-image"><img src={ambulanceImage} alt="Ambulance outside a hospital"/><b>Service information</b></div></aside></div></div></section>

      <section className="hp-emergency-cta" id="contact"><div className="hp-container hp-cta-inner"><div><p className="hp-eyebrow">Booking service status</p><h2>Need an ambulance?</h2><p>The online booking backend is not connected yet.</p></div><HeartPulse className="hp-cta-heart"/><div className="hp-cta-actions"><a className="hp-button hp-button-primary" href="#booking">Enter trip details</a><a className="hp-button hp-button-outline" href="#hospitals">Hospital directory status <ArrowRight size={18}/></a></div><img src={ambulanceImage} alt="Ambulance outside a medical facility"/></div></section>
    </main>

    <footer className="hp-footer"><div className="hp-container"><div className="hp-footer-grid"><div className="hp-footer-brand"><a className="hp-brand" href="#home"><img src={brandEmblem} alt=""/><span>My<strong>Ambulance</strong></span></a><h3>MyAmbulance</h3><p>Browse the public homepage and enter trip details. Booking is not connected yet.</p></div><FooterLinks title="Quick Links" links={[["Home", "#home"], ["Find Ambulance", "#booking"], ["Hospitals", "#hospitals"], ["About Us", "#about"], ["Contact", "#contact"]]} /><FooterLinks title="Our Services" links={ambulanceTypes.map((type) => [type.name, '#ambulance-types'])}/><div className="hp-footer-links"><h3>Service status</h3><span>Hospital directory unavailable</span><span>Ambulance search unavailable</span><span>Booking unavailable</span></div></div><div className="hp-footer-bottom"><span>© 2026 MyAmbulance. All rights reserved.</span><span>Built with care for every journey.</span></div></div></footer>
  </div>;
};

const FooterLinks = ({ title, links }) => <div className="hp-footer-links"><h3>{title}</h3>{links.map(([label, href]) => <a key={label} href={href}>{label}</a>)}</div>;

export default Homepage;
