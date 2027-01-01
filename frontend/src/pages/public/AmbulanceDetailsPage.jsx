import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Ambulance, ArrowLeft, CheckCircle2, Clock3, MapPin, ShieldCheck } from 'lucide-react';
import { getAmbulance, searchAmbulances } from '../../services/ambulance.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ambulanceImage from '../../assets/login/page-ambulance.png';
import blsAmbulanceImage from '../../assets/ambulances/bls.jpg';
import alsAmbulanceImage from '../../assets/ambulances/als.jpg';
import icuAmbulanceImage from '../../assets/ambulances/icu.jpg';
import neonatalAmbulanceImage from '../../assets/ambulances/neonatal.jpg';
import './AmbulanceDetailsPage.css';

const categoryCatalog = [
  {
    code: 'BLS',
    title: 'Basic Life Support',
    image: blsAmbulanceImage,
    description: 'Safe transport with essential first aid, monitoring, and continuous oxygen support.',
    facilities: ['OXYGEN', 'FIRST_AID', 'STRETCHER', 'WHEELCHAIR']
  },
  {
    code: 'ALS',
    title: 'Advanced Life Support',
    image: alsAmbulanceImage,
    description: 'Advanced cardiac monitoring, defibrillation, and critical care support during transit.',
    facilities: ['OXYGEN', 'CARDIAC_MONITOR', 'DEFIBRILLATOR', 'VENTILATOR', 'FIRST_AID', 'STRETCHER']
  },
  {
    code: 'ICU',
    title: 'ICU Ambulance',
    image: icuAmbulanceImage,
    description: 'Mobile intensive care unit equipped for critically ill patients requiring continuous monitoring.',
    facilities: ['VENTILATOR', 'CARDIAC_MONITOR', 'OXYGEN', 'DEFIBRILLATOR', 'FIRST_AID', 'STRETCHER']
  },
  {
    code: 'NEONATAL',
    title: 'Neonatal Ambulance',
    image: neonatalAmbulanceImage,
    description: 'Specialized transport built for newborns and infants with thermal and oxygen care.',
    facilities: ['OXYGEN', 'CARDIAC_MONITOR', 'VENTILATOR', 'FIRST_AID', 'STRETCHER']
  }
];
const categoryImages = Object.fromEntries(categoryCatalog.map((item) => [item.code, item.image]));
const pune = { latitude: 18.5204, longitude: 73.8567 };

export default function AmbulanceDetailsPage() {
  const { ambulanceId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [ambulance, setAmbulance] = useState(null);
  const [availableList, setAvailableList] = useState([]);
  const [selectedCode, setSelectedCode] = useState('BLS');
  const [state, setState] = useState('loading');

  useEffect(() => {
    let active = true;
    setState('loading');
    setAmbulance(null);
    if (ambulanceId) {
      getAmbulance(ambulanceId)
        .then(({ data }) => {
          if (active) {
            const item = data.data.ambulance;
            setAmbulance(item);
            if (item?.category) setSelectedCode(item.category);
            setState('ready');
          }
        })
        .catch(() => { if (active) setState('error'); });
    } else {
      searchAmbulances(pune)
        .then(({ data }) => {
          if (active) {
            const items = data.data.items || [];
            setAvailableList(items);
            if (items[0]?.category) setSelectedCode(items[0].category);
            setState('ready');
          }
        })
        .catch(() => {
          if (active) {
            setAvailableList([]);
            setState('ready');
          }
        });
    }
    return () => { active = false; };
  }, [ambulanceId]);

  if (state === 'loading') return <main className="ambulance-details-page"><p className="details-state">Loading ambulance details...</p></main>;
  if (ambulanceId && (state === 'error' || !ambulance)) return <main className="ambulance-details-page"><p className="details-state" role="alert">This ambulance could not be loaded.</p><Link className="details-link" to="/find-ambulance">Back to search</Link></main>;

  const liveMatch = ambulanceId
    ? ambulance
    : availableList.find((item) => item.category === selectedCode) || null;
  const spec = categoryCatalog.find((item) => item.code === (liveMatch?.category || selectedCode)) || categoryCatalog[0];
  const hospital = liveMatch?.hospital;
  const available = liveMatch
    ? (ambulanceId
      ? (liveMatch.isActive && liveMatch.operationalStatus === 'READY' && liveMatch.availabilityStatus === 'AVAILABLE')
      : (liveMatch.isActive ?? true))
    : false;
  const availability = liveMatch ? (available ? 'Available now' : 'Currently unavailable') : 'Check live availability';
  const facilities = liveMatch?.facilities?.length ? liveMatch.facilities : spec.facilities;
  const heroImage = categoryImages[spec.code] || ambulanceImage;
  const bookingState = location.state?.booking || (liveMatch?.id ? { preferredAmbulanceId: liveMatch.id, requestedCategory: spec.code } : { requestedCategory: spec.code });
  const bookPath = user?.role === 'PATIENT' ? '/patient/book' : '/login/user';

  return <main className="ambulance-details-page"><div className="details-wrap">
    <div className="details-breadcrumb"><Link to="/find-ambulance">Find Ambulance</Link><span>/</span><span>Ambulance details</span></div>
    <Link className="details-back" to="/find-ambulance"><ArrowLeft size={16}/>Back to available ambulances</Link>
    {!ambulanceId && <div className="details-type-tabs" role="tablist" aria-label="Ambulance types">
      {categoryCatalog.map((item) => {
        const hasLive = availableList.some((v) => v.category === item.code);
        return <button key={item.code} type="button" role="tab" aria-selected={selectedCode === item.code} className={`details-type-tab${selectedCode === item.code ? ' is-active' : ''}`} onClick={() => setSelectedCode(item.code)}>
          <img src={item.image} alt="" />
          <span><b>{item.title}</b><small>{hasLive ? 'Available nearby' : item.code}</small></span>
        </button>;
      })}
    </div>}
    <div className="details-grid"><section className="details-main-card"><div className="details-image"><img src={heroImage} alt={`${spec.title} ambulance`} /></div><div className="details-copy"><span className="details-kicker"><ShieldCheck size={16}/>Trusted &amp; verified</span><h1>{spec.code} Ambulance</h1><p className="details-lead">{liveMatch?.description || hospital?.name || spec.description}</p><div className="details-meta"><span><Ambulance size={18}/>{spec.code} category</span><span><CheckCircle2 size={18}/>{availability}</span><span><Clock3 size={18}/>Live location supported</span></div><h2>Key medical equipment</h2><div className="details-facilities">{facilities.map(item => <span key={item}><CheckCircle2 size={15}/>{item.replaceAll('_', ' ')}</span>)}</div></div></section>
      <aside className="details-book-card"><div className={`details-book-heading${!liveMatch ? ' is-neutral' : ''}`}><span>{availability}</span><CheckCircle2 size={18}/></div><h2>{liveMatch ? 'Ready for your booking?' : `Book ${spec.code} Ambulance`}</h2><p>{hospital?.name || 'Approved hospital operator'}{hospital?.city ? ` · ${hospital.city}` : ''}</p><div className="details-route"><span><MapPin size={17}/><b>Pickup location</b><small>Set this during booking</small></span><span><MapPin size={17}/><b>Destination hospital</b><small>Choose from approved hospitals</small></span></div>{available ? <Link className="details-book-button" to={bookPath} state={user?.role === 'PATIENT' ? bookingState : { from: '/patient/book', booking: bookingState }}>{user?.role === 'PATIENT' ? 'Book this ambulance' : 'Sign in to book'}</Link> : <Link className="details-book-button" to={`/find-ambulance?type=${spec.code}`}>Find {spec.code} ambulance</Link>}<small>Call 108 for immediate emergency assistance.</small></aside></div>
    <section className="details-overview"><div className="details-overview-heading"><ShieldCheck size={22}/><div><h2>Ambulance overview</h2><p>{liveMatch?.description || spec.description}</p></div></div><div className="details-overview-columns"><div><h3>Medical facilities</h3>{facilities.map(item => <span key={item}><CheckCircle2 size={15}/>{item.replaceAll('_', ' ')}</span>)}</div><div><h3>Availability &amp; arrival</h3><span><CheckCircle2 size={15}/>{availability}</span><span><Clock3 size={15}/>Arrival information is provided during booking</span></div></div></section>
  </div></main>;
}
