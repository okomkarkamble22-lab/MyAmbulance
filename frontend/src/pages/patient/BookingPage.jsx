import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, LocateFixed, MapPin, Search } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import LiveTrackingMap from '../../components/map/LiveTrackingMap.jsx';
import { searchAmbulances } from '../../services/ambulance.js';
import { listHospitals } from '../../services/hospital.js';
import { createBooking } from '../../services/booking.js';
import environment from '../../config/environment.js';
import { isValidLatLng, searchPickupPlaces, toLatLngTuple } from '../../utils/geo.js';

const categories = ['BLS', 'ALS', 'ICU', 'NEONATAL'];
const facilities = ['OXYGEN', 'VENTILATOR', 'CARDIAC_MONITOR', 'DEFIBRILLATOR', 'FIRST_AID', 'STRETCHER', 'WHEELCHAIR'];
const messageOf = (error) => {
  const details = error.response?.data?.errors;
  if (Array.isArray(details) && details.length > 0) {
    return `${error.response?.data?.message || 'Validation failed'}: ${details.map((item) => item.msg || item.path).join(', ')}`;
  }
  return error.userMessage || error.response?.data?.message || 'The request could not be completed.';
};

const BookingPage = () => {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const prefill = routerLocation.state || {};
  const [hospitals, setHospitals] = useState([]);
  const [hospitalState, setHospitalState] = useState('loading');
  const [form, setForm] = useState({
    pickupDescription: prefill.pickupDescription || '',
    latitude: prefill.latitude != null ? String(prefill.latitude) : '',
    longitude: prefill.longitude != null ? String(prefill.longitude) : '',
    destinationHospitalId: prefill.destinationHospitalId || '',
    requestedCategory: prefill.requestedCategory || 'BLS',
    requiredFacilities: Array.isArray(prefill.requiredFacilities) ? prefill.requiredFacilities : []
  });
  const [userLocation, setUserLocation] = useState(null);
  const [userAccuracy, setUserAccuracy] = useState(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState([]);
  const [placeNotice, setPlaceNotice] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [success, setSuccess] = useState(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  useEffect(() => {
    setHospitalState('loading');
    listHospitals({ limit: 100 })
      .then(({ data }) => {
        setHospitals(data.data.items || []);
        setHospitalState('ready');
      })
      .catch((requestError) => {
        setHospitalState('error');
        setError(messageOf(requestError));
      });
  }, []);

  const selectedFacilities = useMemo(() => form.requiredFacilities.join(', '), [form.requiredFacilities]);
  const selectedHospital = useMemo(
    () => hospitals.find((hospital) => hospital.id === form.destinationHospitalId) || null,
    [form.destinationHospitalId, hospitals]
  );

  const pickupPosition = useMemo(
    () => (form.latitude !== '' && form.longitude !== '' && isValidLatLng(form.latitude, form.longitude)
      ? [Number(form.latitude), Number(form.longitude)]
      : null),
    [form.latitude, form.longitude]
  );

  const destinationPosition = useMemo(
    () => toLatLngTuple(selectedHospital?.location || selectedHospital),
    [selectedHospital]
  );

  const ambulanceMarkers = useMemo(
    () => results
      .map((ambulance) => {
        const position = toLatLngTuple(ambulance.location);
        if (!position) return null;
        return {
          id: ambulance.id,
          position,
          label: ambulance.category?.[0] || 'A',
          title: `${ambulance.category} Ambulance`,
          subtitle: `${ambulance.hospital?.name || 'Approved operator'} · ${ambulance.distanceKm} km away`
        };
      })
      .filter(Boolean),
    [results]
  );

  const toggleFacility = (facility) => setForm((current) => ({
    ...current,
    requiredFacilities: current.requiredFacilities.includes(facility)
      ? current.requiredFacilities.filter((item) => item !== facility)
      : [...current.requiredFacilities, facility]
  }));

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('This browser does not provide location access. Enter coordinates or pick a point on the map.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation([coords.latitude, coords.longitude]);
        setUserAccuracy(coords.accuracy);
        // Only fill pickup coordinates if the user has not already entered them manually.
        setForm((current) => (
          current.latitude === '' && current.longitude === ''
            ? { ...current, latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) }
            : current
        ));
        setError('');
      },
      (geoError) => {
        const msg = geoError?.code === 1
          ? 'Location access was denied. Click the map or enter pickup coordinates manually.'
          : 'Unable to determine your location. Click the map or enter coordinates manually.';
        setError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSelectPickupOnMap = (lat, lng) => {
    setForm((current) => ({
      ...current,
      latitude: lat.toFixed(6),
      longitude: lng.toFixed(6)
    }));
    setError('');
  };

  const handleSearchPlace = async () => {
    setPlaceNotice('');
    if (!placeQuery.trim()) return;
    if (!environment.geocodingApiUrl) {
      setPlaceNotice('Address search is not configured for this environment. Click the map or enter coordinates directly.');
      return;
    }
    const response = await searchPickupPlaces(placeQuery);
    if (!response.available) {
      setPlaceNotice('Address search is temporarily unavailable. Click the map or enter coordinates manually.');
      return;
    }
    setPlaceResults(response.items);
    if (!response.items.length) setPlaceNotice('No matching pickup places found.');
  };

  const applyPlace = (place) => {
    setForm((current) => ({
      ...current,
      pickupDescription: place.label,
      latitude: place.latitude.toFixed(6),
      longitude: place.longitude.toFixed(6)
    }));
    setPlaceResults([]);
    setPlaceNotice('');
  };

  const search = async (event) => {
    event.preventDefault();
    setError('');
    setBookingError('');
    setSuccess(null);
    setSelected(null);
    if (form.pickupDescription.trim().length < 3 || !pickupPosition) {
      setError('Enter a pickup description (at least 3 characters) and valid coordinates (or click the map) first.');
      return;
    }
    setState('loading');
    try {
      const { data } = await searchAmbulances({
        latitude: form.latitude,
        longitude: form.longitude,
        category: form.requestedCategory,
        facility: form.requiredFacilities
      });
      setResults(data.data.items || []);
      setState(data.data.items?.length ? 'ready' : 'empty');
    } catch (requestError) {
      setState('error');
      setError(messageOf(requestError));
    }
  };

  const book = async () => {
    if (!selected || !form.destinationHospitalId) {
      const msg = 'Select an ambulance and an approved destination hospital before confirming.';
      setBookingError(msg);
      setError(msg);
      return;
    }
    if (form.pickupDescription.trim().length < 3 || !pickupPosition) {
      const msg = 'Enter a pickup description (at least 3 characters) and valid coordinates.';
      setBookingError(msg);
      setError(msg);
      return;
    }
    setBookingBusy(true);
    setError('');
    setBookingError('');
    try {
      const key = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      const { data } = await createBooking({
        ambulanceId: selected.id,
        destinationHospitalId: form.destinationHospitalId,
        pickup: {
          description: form.pickupDescription.trim(),
          latitude: Number(form.latitude),
          longitude: Number(form.longitude)
        },
        requestedCategory: form.requestedCategory,
        requiredFacilities: form.requiredFacilities
      }, key);
      setSuccess(data.data.booking);
      setSelected(null);
      setResults([]);
      setState('idle');
      navigate(`/patient/ride/${data.data.booking.id}`, {
        state: { justRequested: true }
      });
    } catch (requestError) {
      const msg = messageOf(requestError);
      setBookingError(msg);
      setError(msg);
    } finally {
      setBookingBusy(false);
    }
  };

  const handleSelectAmbulanceMarker = (ambulanceId) => {
    const match = results.find((item) => item.id === ambulanceId);
    if (match) setSelected(match);
  };

  return (
    <DashboardShell title="Book an ambulance" eyebrow="User booking">
      {success && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-[#16A34A]">
          <div>
            <p className="font-bold">Booking confirmed</p>
            <p className="text-sm text-[#171717]">Reference: {success.bookingReference}</p>
          </div>
          <Link className="rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-bold text-white" to={`/patient/bookings/${success.id}`}>
            Track booking
          </Link>
        </div>
      )}
      {error && (
        <div role="alert" className="mb-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-[#B91C1C]">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <form onSubmit={search} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-[#FFF1E8] p-3 text-[#DC2626]"><LocateFixed /></div>
            <div>
              <h2 className="text-xl font-bold text-[#171717]">Trip details</h2>
              <p className="text-sm text-[#525252]">Click the map, use GPS, or enter coordinates. Manual entries are never overwritten.</p>
            </div>
          </div>

          <div className="mb-5">
            <LiveTrackingMap
              pickup={pickupPosition}
              pickupDescription={form.pickupDescription}
              destination={destinationPosition}
              destinationName={selectedHospital?.name}
              destinationAddress={selectedHospital?.address}
              userLocation={userLocation}
              userAccuracy={userAccuracy}
              ambulances={ambulanceMarkers}
              selectedAmbulanceId={selected?.id}
              onSelectAmbulance={handleSelectAmbulanceMarker}
              onSelectPickup={handleSelectPickupOnMap}
              heightClass="h-[280px] sm:h-[340px]"
              ariaLabel="Pickup and ambulance selection map"
            />
            <p className="mt-2 flex items-center gap-1.5 text-xs text-[#525252]">
              <MapPin size={13} className="text-[#DC2626]" />
              Tap anywhere on the map or drag the pickup pin (P) to set pickup coordinates.
            </p>
          </div>

          {environment.geocodingApiUrl && (
            <div className="mb-4">
              <label className="text-sm font-bold text-[#171717]">Search pickup place</label>
              <div className="mt-1 flex gap-2">
                <input
                  value={placeQuery}
                  onChange={(event) => setPlaceQuery(event.target.value)}
                  placeholder="Search landmark or street name"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleSearchPlace}
                  className="rounded-lg border border-neutral-300 px-3 py-2.5 text-sm font-bold text-[#171717] hover:bg-neutral-50"
                >
                  Find
                </button>
              </div>
              {placeNotice && <p className="mt-1.5 text-xs text-[#525252]">{placeNotice}</p>}
              {placeResults.length > 0 && (
                <ul className="mt-2 grid gap-1 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-2">
                  {placeResults.map((place) => (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => applyPlace(place)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#171717] hover:bg-[#FFF1E8]"
                      >
                        {place.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="text-sm font-bold text-[#171717]">Pickup description</span>
              <input
                required
                minLength={3}
                value={form.pickupDescription}
                onChange={(event) => setForm({ ...form, pickupDescription: event.target.value })}
                placeholder="e.g. Main gate, 12 MG Road"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"
              />
            </label>
            <label>
              <span className="text-sm font-bold text-[#171717]">Latitude</span>
              <input
                required
                type="number"
                step="any"
                value={form.latitude}
                onChange={(event) => setForm({ ...form, latitude: event.target.value })}
                placeholder="20.5937"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"
              />
            </label>
            <label>
              <span className="text-sm font-bold text-[#171717]">Longitude</span>
              <input
                required
                type="number"
                step="any"
                value={form.longitude}
                onChange={(event) => setForm({ ...form, longitude: event.target.value })}
                placeholder="78.9629"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={useCurrentLocation}
            className="mt-3 inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-[#B91C1C] hover:bg-red-50"
          >
            <LocateFixed size={16} /> Use my current location
          </button>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label>
              <span className="text-sm font-bold text-[#171717]">Destination hospital</span>
              <select
                required
                value={form.destinationHospitalId}
                onChange={(event) => setForm({ ...form, destinationHospitalId: event.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"
              >
                <option value="">
                  {hospitalState === 'loading'
                    ? 'Loading approved hospitals…'
                    : hospitalState === 'error'
                      ? 'Unable to load hospitals'
                      : hospitals.length
                        ? 'Select an approved hospital'
                        : 'No approved hospitals available'}
                </option>
                {hospitals.map((hospital) => (
                  <option value={hospital.id} key={hospital.id}>{hospital.name} · {hospital.city}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="text-sm font-bold text-[#171717]">Ambulance type</span>
              <select
                value={form.requestedCategory}
                onChange={(event) => setForm({ ...form, requestedCategory: event.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3"
              >
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
          </div>

          <fieldset className="mt-6">
            <legend className="text-sm font-bold text-[#171717]">Required facilities</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {facilities.map((facility) => (
                <label
                  key={facility}
                  className={`cursor-pointer rounded-full border px-3 py-2 text-xs font-bold ${
                    form.requiredFacilities.includes(facility)
                      ? 'border-[#DC2626] bg-red-50 text-[#B91C1C]'
                      : 'border-neutral-200 text-[#525252]'
                  }`}
                >
                  <input
                    className="sr-only"
                    type="checkbox"
                    checked={form.requiredFacilities.includes(facility)}
                    onChange={() => toggleFacility(facility)}
                  />
                  {facility}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#525252]">{selectedFacilities || 'No additional facility requirement selected.'}</p>
          </fieldset>

          <button
            disabled={state === 'loading'}
            className="mt-7 inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-5 py-3 font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60"
          >
            <Search size={18} />
            {state === 'loading' ? 'Searching…' : 'Find available ambulances'}
          </button>
        </form>

        <aside className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold text-[#171717]">Choose your ambulance</h2>
          <p className="mt-1 text-sm text-[#525252]">Only backend-confirmed availability is shown. Click a card or map pin.</p>
          <div className="mt-5 grid gap-3">
            {state === 'loading' && <div className="rounded-xl border border-red-100 bg-red-50 p-5 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-red-200 border-t-[#DC2626]"/><p className="mt-3 font-bold text-[#171717]">Searching for Available Drivers Near You</p><p className="mt-1 text-sm text-[#525252]">We are finding an available ambulance and notifying nearby drivers. Please wait while we connect you.</p><p className="mt-3 text-xs font-semibold text-[#B91C1C]">Selected type: {form.requestedCategory}</p></div>}
            {state === 'loading' && <Loader />}
            {state === 'empty' && <p className="rounded-xl bg-[#FAFAFA] p-4 text-sm text-[#525252]">No nearby ambulance matches these requirements.</p>}
            {state === 'error' && <p className="rounded-xl bg-red-50 p-4 text-sm text-[#B91C1C]">Search failed. Correct the trip details and try again.</p>}
            {state === 'idle' && <p className="rounded-xl bg-[#FAFAFA] p-4 text-sm text-[#525252]">Search to see current ambulance inventory.</p>}
            {results.map((ambulance) => (
              <button
                type="button"
                key={ambulance.id}
                onClick={() => setSelected(ambulance)}
                className={`rounded-xl border p-4 text-left ${selected?.id === ambulance.id ? 'border-[#DC2626] bg-red-50' : 'border-neutral-200 hover:border-red-300'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#171717]">{ambulance.category} Ambulance</p>
                    <p className="mt-1 text-xs text-[#525252]">{ambulance.hospital?.name || 'Approved operator'}</p>
                  </div>
                  <StatusBadge status="AVAILABLE" />
                </div>
                <p className="mt-3 text-xs text-[#525252]">{ambulance.facilities?.join(' · ') || 'No listed facilities'}</p>
                <p className="mt-2 text-xs font-bold text-[#B91C1C]">{ambulance.distanceKm} km straight-line away</p>
              </button>
            ))}
            {bookingError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-[#B91C1C]">
                {bookingError}
              </p>
            )}
            {selected && (
              <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-3">
                <div className="text-xs text-[#525252]">
                  <p className="font-bold text-[#171717]">Ready to request</p>
                  <p className="mt-1">
                    {selected.category} ambulance ({selected.hospital?.name || 'Approved operator'})
                    {selectedHospital ? ` → ${selectedHospital.name}` : ' · select a destination hospital'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={book}
                  disabled={bookingBusy}
                  className="w-full rounded-lg bg-[#DC2626] px-4 py-3 font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                >
                  {bookingBusy ? 'Sending request…' : 'Request Ambulance'}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </DashboardShell>
  );
};

export default BookingPage;
