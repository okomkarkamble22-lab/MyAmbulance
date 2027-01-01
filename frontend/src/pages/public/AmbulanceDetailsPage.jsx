import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Ambulance, ArrowLeft, CheckCircle2, Clock3, MapPin, ShieldCheck } from 'lucide-react';
import { getAmbulance } from '../../services/ambulance.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ambulanceImage from '../../assets/login/page-ambulance.png';
import './AmbulanceDetailsPage.css';

export default function AmbulanceDetailsPage() {
  const { ambulanceId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [ambulance, setAmbulance] = useState(null);
  const [state, setState] = useState('loading');
  useEffect(() => {
    let active = true;
    getAmbulance(ambulanceId).then(({ data }) => { if (active) { setAmbulance(data.data.ambulance); setState('ready'); } }).catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, [ambulanceId]);
  const bookingState = location.state?.booking || { preferredAmbulanceId: ambulanceId };
  if (state === 'loading') return <main className="ambulance-details-page"><p className="details-state">Loading ambulance details...</p></main>;
  if (state === 'error' || !ambulance) return <main className="ambulance-details-page"><p className="details-state" role="alert">This ambulance could not be loaded.</p><Link className="details-link" to="/find-ambulance">Back to search</Link></main>;
  const hospital = ambulance.hospital;
  const available = ambulance.isActive && ambulance.operationalStatus === 'READY' && ambulance.availabilityStatus === 'AVAILABLE';
  const availability = available ? 'Available now' : 'Currently unavailable';
  const facilities = ambulance.facilities?.length ? ambulance.facilities : ['Facilities not listed'];
  const bookPath = user?.role === 'PATIENT' ? '/patient/book' : '/login/user';
  return <main className="ambulance-details-page"><div className="details-wrap">
    <div className="details-breadcrumb"><Link to="/find-ambulance">Find Ambulance</Link><span>/</span><span>Ambulance details</span></div>
    <Link className="details-back" to="/find-ambulance"><ArrowLeft size={16}/>Back to available ambulances</Link>
    <div className="details-grid"><section className="details-main-card"><div className="details-image"><img src={ambulanceImage} alt={`${ambulance.category} ambulance`} /></div><div className="details-copy"><span className="details-kicker"><ShieldCheck size={16}/>Trusted &amp; verified</span><h1>{ambulance.category} Ambulance</h1><p className="details-lead">{ambulance.description || hospital?.name || 'Approved ambulance operator'}</p><div className="details-meta"><span><Ambulance size={18}/>{ambulance.category} category</span><span><CheckCircle2 size={18}/>{availability}</span><span><Clock3 size={18}/>Live location supported</span></div><h2>Key medical equipment</h2><div className="details-facilities">{facilities.map(item => <span key={item}><CheckCircle2 size={15}/>{item.replaceAll('_', ' ')}</span>)}</div></div></section>
      <aside className="details-book-card"><div className="details-book-heading"><span>{availability}</span><CheckCircle2 size={18}/></div><h2>Ready for your booking?</h2><p>{hospital?.name || 'Approved hospital operator'}{hospital?.city ? ` · ${hospital.city}` : ''}</p><div className="details-route"><span><MapPin size={17}/><b>Pickup location</b><small>Set this during booking</small></span><span><MapPin size={17}/><b>Destination hospital</b><small>Choose from approved hospitals</small></span></div>{available ? <Link className="details-book-button" to={bookPath} state={user?.role === 'PATIENT' ? bookingState : { from: '/patient/book', booking: bookingState }}>{user?.role === 'PATIENT' ? 'Book this ambulance' : 'Sign in to book'}</Link> : <Link className="details-book-button" to="/find-ambulance">Find another ambulance</Link>}<small>Call 108 for immediate emergency assistance.</small></aside></div>
    <section className="details-overview"><div className="details-overview-heading"><ShieldCheck size={22}/><div><h2>Ambulance overview</h2><p>{ambulance.description || `A ${ambulance.category} ambulance for supported medical transport.`}</p></div></div><div className="details-overview-columns"><div><h3>Medical facilities</h3>{facilities.map(item => <span key={item}><CheckCircle2 size={15}/>{item.replaceAll('_', ' ')}</span>)}</div><div><h3>Availability &amp; arrival</h3><span><CheckCircle2 size={15}/>{availability}</span><span><Clock3 size={15}/>Arrival information is provided during booking</span></div></div></section>
  </div></main>;
}
