import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Ambulance, LocateFixed, Search } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { searchAmbulances } from '../../services/ambulance.js';
import { listHospitals } from '../../services/hospital.js';
import { createBooking } from '../../services/booking.js';
import { useAuth } from '../../context/AuthContext.jsx';

const categories = ['BLS', 'ALS', 'ICU', 'NEONATAL'];
const facilities = ['OXYGEN', 'VENTILATOR', 'CARDIAC_MONITOR', 'DEFIBRILLATOR', 'FIRST_AID', 'STRETCHER', 'WHEELCHAIR'];
const messageOf = (error) => error.userMessage || error.response?.data?.message || 'The request could not be completed.';

const BookingPage = () => {
  const { user } = useAuth();
  const [hospitals, setHospitals] = useState([]);
  const [form, setForm] = useState({ pickupDescription: '', latitude: '', longitude: '', destinationHospitalId: '', requestedCategory: 'BLS', requiredFacilities: [] });
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  useEffect(() => { listHospitals({ limit: 100 }).then(({ data }) => setHospitals(data.data.items || [])).catch((requestError) => setError(messageOf(requestError))); }, []);
  const selectedFacilities = useMemo(() => form.requiredFacilities.join(', '), [form.requiredFacilities]);
  const toggleFacility = (facility) => setForm((current) => ({ ...current, requiredFacilities: current.requiredFacilities.includes(facility) ? current.requiredFacilities.filter((item) => item !== facility) : [...current.requiredFacilities, facility] }));
  const useLocation = () => {
    if (!navigator.geolocation) { setError('This browser does not provide location access. Enter coordinates manually.'); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => setForm((current) => ({ ...current, latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) })), () => setError('Location access was denied. Enter pickup coordinates manually.'), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  };
  const search = async (event) => {
    event.preventDefault(); setError(''); setSuccess(null); setSelected(null);
    if (!form.pickupDescription.trim() || form.latitude === '' || form.longitude === '') { setError('Enter a pickup description and valid coordinates first.'); return; }
    setState('loading');
    try { const { data } = await searchAmbulances({ latitude: form.latitude, longitude: form.longitude, category: form.requestedCategory, facility: form.requiredFacilities }); setResults(data.data.items || []); setState(data.data.items?.length ? 'ready' : 'empty'); }
    catch (requestError) { setState('error'); setError(messageOf(requestError)); }
  };
  const book = async () => {
    if (!selected || !form.destinationHospitalId) { setError('Select an ambulance and destination hospital.'); return; }
    setBookingBusy(true); setError('');
    try {
      const key = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      const { data } = await createBooking({ ambulanceId: selected.id, destinationHospitalId: form.destinationHospitalId, pickup: { description: form.pickupDescription, latitude: Number(form.latitude), longitude: Number(form.longitude) }, requestedCategory: form.requestedCategory, requiredFacilities: form.requiredFacilities }, key);
      setSuccess(data.data.booking); setSelected(null); setResults([]); setState('idle');
    } catch (requestError) { setError(messageOf(requestError)); } finally { setBookingBusy(false); }
  };
  return <DashboardShell title="Book an ambulance" eyebrow="User booking">
    {success && <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-green-800"><div><p className="font-bold">Booking confirmed</p><p className="text-sm">Reference: {success.bookingReference}</p></div><a className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white" href={`/patient/bookings/${success.id}`}>View booking</a></div>}
    {error && <div role="alert" className="mb-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><AlertCircle size={18} />{error}</div>}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <form onSubmit={search} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-red-100 p-3 text-red-700"><LocateFixed /></div><div><h2 className="text-xl font-bold">Trip details</h2><p className="text-sm text-neutral-500">Search uses real available ambulances and recent recorded locations.</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2"><label className="sm:col-span-2"><span className="text-sm font-bold">Pickup description</span><input required value={form.pickupDescription} onChange={(event) => setForm({ ...form, pickupDescription: event.target.value })} placeholder="e.g. Main gate, 12 MG Road" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3" /></label><label><span className="text-sm font-bold">Latitude</span><input required type="number" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} placeholder="20.5937" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3" /></label><label><span className="text-sm font-bold">Longitude</span><input required type="number" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} placeholder="78.9629" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3" /></label></div>
        <button type="button" onClick={useLocation} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50"><LocateFixed size={16} /> Use my current location</button>
        <div className="mt-6 grid gap-4 sm:grid-cols-2"><label><span className="text-sm font-bold">Destination hospital</span><select required value={form.destinationHospitalId} onChange={(event) => setForm({ ...form, destinationHospitalId: event.target.value })} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"><option value="">Select an approved hospital</option>{hospitals.map((hospital) => <option value={hospital.id} key={hospital.id}>{hospital.name} · {hospital.city}</option>)}</select></label><label><span className="text-sm font-bold">Ambulance type</span><select value={form.requestedCategory} onChange={(event) => setForm({ ...form, requestedCategory: event.target.value })} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3">{categories.map((category) => <option key={category}>{category}</option>)}</select></label></div>
        <fieldset className="mt-6"><legend className="text-sm font-bold">Required facilities</legend><div className="mt-2 flex flex-wrap gap-2">{facilities.map((facility) => <label key={facility} className={`cursor-pointer rounded-full border px-3 py-2 text-xs font-bold ${form.requiredFacilities.includes(facility) ? 'border-red-600 bg-red-50 text-red-700' : 'border-neutral-200 text-neutral-600'}`}><input className="sr-only" type="checkbox" checked={form.requiredFacilities.includes(facility)} onChange={() => toggleFacility(facility)} />{facility}</label>)}</div><p className="mt-2 text-xs text-neutral-500">{selectedFacilities || 'No additional facility requirement selected.'}</p></fieldset>
        <button disabled={state === 'loading'} className="mt-7 inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-60"><Search size={18} />{state === 'loading' ? 'Searching…' : 'Find available ambulances'}</button>
      </form>
      <aside className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Choose your ambulance</h2><p className="mt-1 text-sm text-neutral-500">Only backend-confirmed availability is shown.</p><div className="mt-5 grid gap-3">{state === 'loading' && <Loader />}{state === 'empty' && <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-600">No nearby ambulance matches these requirements.</p>}{state === 'error' && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">Search failed. Correct the trip details and try again.</p>}{state === 'idle' && <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-600">Search to see current ambulance inventory.</p>}{results.map((ambulance) => <button type="button" key={ambulance.id} onClick={() => setSelected(ambulance)} className={`text-left rounded-xl border p-4 ${selected?.id === ambulance.id ? 'border-red-600 bg-red-50' : 'border-neutral-200 hover:border-red-300'}`}><div className="flex items-start justify-between gap-2"><div><p className="font-bold">{ambulance.category} Ambulance</p><p className="mt-1 text-xs text-neutral-500">{ambulance.hospital?.name || 'Approved operator'}</p></div><StatusBadge status="AVAILABLE" /></div><p className="mt-3 text-xs text-neutral-600">{ambulance.facilities?.join(' · ') || 'No listed facilities'}</p><p className="mt-2 text-xs font-bold text-red-700">{ambulance.distanceKm} km away</p></button>)}{selected && <button type="button" onClick={book} disabled={bookingBusy} className="rounded-lg bg-red-600 px-4 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-60">{bookingBusy ? 'Confirming…' : `Confirm ${selected.category} booking`}</button>}</div></aside>
    </div>
  </DashboardShell>;
};
export default BookingPage;
