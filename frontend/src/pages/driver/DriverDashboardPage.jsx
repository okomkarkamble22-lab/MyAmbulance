import { useEffect, useRef, useState } from 'react';
import { Check, LocateFixed, Radio, X } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import LiveTrackingMap from '../../components/map/LiveTrackingMap.jsx';
import { getDriverProfile, recordLocation } from '../../services/driver.js';
import { acceptBooking, listBookings, rejectBooking, updateBookingStatus } from '../../services/booking.js';
import { useSocket } from '../../context/SocketContext.jsx';

const activeStatuses = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const messageOf = (error, fallback) => error.userMessage || error.response?.data?.message || fallback;

const DriverDashboardPage = () => {
  const { socket, status: socketStatus } = useSocket();
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const watchRef = useRef(null);
  const lastSentRef = useRef(0);

  const load = async () => {
    setState('loading');
    try {
      const [driver, booking] = await Promise.all([getDriverProfile(), listBookings({ limit: 100 })]);
      setProfile(driver.data.data.driver);
      setBookings(booking.data.data.items || []);
      setState('ready');
    } catch (requestError) { setError(messageOf(requestError, 'Driver workspace could not be loaded.')); setState('error'); }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const handleStatus = (event) => {
      setBookings((current) => current.map((item) => item.id === event.bookingId ? { ...item, status: event.status, updatedAt: event.updatedAt } : item));
    };
    socket.on('booking:status', handleStatus);
    return () => socket.off('booking:status', handleStatus);
  }, [socket]);

  const active = bookings.find((item) => activeStatuses.includes(item.status));
  useEffect(() => {
    if (!active || !profile?.assignedAmbulance?.id || socketStatus !== 'connected' || !navigator.geolocation) return undefined;
    const report = ({ coords }) => {
      if (Date.now() - lastSentRef.current < 1000) return;
      lastSentRef.current = Date.now();
      socket.emit('driver:location:update', {
        bookingId: active.id,
        ambulanceId: profile.assignedAmbulance.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        heading: Number.isFinite(coords.heading) ? coords.heading : undefined,
        speed: Number.isFinite(coords.speed) && coords.speed >= 0 ? coords.speed : undefined
      }, (result) => { if (result && !result.ok) setError(result.error || 'Location update was rejected.'); });
    };
    const fail = () => setError('Location access was denied or unavailable. The trip will continue without GPS sharing.');
    watchRef.current = navigator.geolocation.watchPosition(report, fail, { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 });
    return () => { if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current); watchRef.current = null; };
  }, [active?.id, profile?.assignedAmbulance?.id, socket, socketStatus]);

  const transition = async (bookingId, nextStatus) => {
    try {
      const response = nextStatus === 'ACCEPTED' ? await acceptBooking(bookingId) : nextStatus === 'REJECTED' ? await rejectBooking(bookingId, 'Driver unavailable') : await updateBookingStatus(bookingId, nextStatus);
      setBookings((current) => current.map((item) => item.id === bookingId ? response.data.data.booking : item));
    } catch (requestError) { setError(messageOf(requestError, 'Booking update failed.')); }
  };

  const sendLocationFallback = () => {
    if (!profile?.assignedAmbulance || !active) return;
    if (!navigator.geolocation) { setError('Location access is unavailable.'); return; }
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try { await recordLocation({ ambulanceId: profile.assignedAmbulance.id, bookingId: active.id, latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }); setError(''); }
      catch (requestError) { setError(messageOf(requestError, 'Location could not be recorded.')); }
    }, () => setError('Location access was denied.'), { enableHighAccuracy: true, timeout: 10000 });
  };

  const pickup = active?.pickup?.location?.coordinates?.length === 2 ? [active.pickup.location.coordinates[1], active.pickup.location.coordinates[0]] : null;
  return <DashboardShell title="Driver dashboard" eyebrow="Driver dispatch">
    {state === 'loading' && <Loader />}{error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {profile && <><div className="grid gap-4 md:grid-cols-3"><div className="rounded-2xl bg-red-600 p-5 text-white"><p className="text-sm text-red-100">Driver verification</p><div className="mt-3"><StatusBadge status={profile.licenceVerificationStatus} /></div><p className="mt-3 text-sm">{profile.employmentStatus}</p></div><div className="rounded-2xl border border-neutral-200 bg-white p-5"><p className="text-sm text-neutral-500">Assigned ambulance</p><p className="mt-3 text-lg font-bold">{profile.assignedAmbulance?.registrationNumber || 'Not assigned'}</p><p className="mt-1 text-sm text-neutral-500">{profile.assignedAmbulance?.category || 'No vehicle'}</p></div><div className="rounded-2xl border border-neutral-200 bg-white p-5"><p className="text-sm text-neutral-500">Location sharing</p><p className="mt-3 flex items-center gap-2 font-semibold"><Radio size={16} className={socketStatus === 'connected' && active ? 'text-green-600' : 'text-neutral-400'} />{active && socketStatus === 'connected' ? 'Sharing active trip GPS' : 'Waiting for active trip'}</p><button onClick={sendLocationFallback} disabled={!active} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-50"><LocateFixed size={16} /> Report once</button></div></div>
      {active && <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Active trip map</h2><p className="mt-1 text-sm text-neutral-500">GPS sharing starts only for an active assigned trip.</p></div><StatusBadge status={active.status} /></div><LiveTrackingMap pickup={pickup} /></section>}
      <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Booking requests and trips</h2><p className="mt-1 text-sm text-neutral-500">Only bookings assigned to this Driver are returned by the backend.</p><div className="mt-5 grid gap-3">{!bookings.length && <p className="rounded-xl bg-neutral-50 p-5 text-sm text-neutral-600">No assigned booking requests.</p>}{bookings.map((booking) => <article key={booking.id} className="rounded-xl border border-neutral-200 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold">{booking.bookingReference}</p><p className="mt-1 text-sm text-neutral-500">Pickup: {booking.pickup?.description}</p></div><StatusBadge status={booking.status} /></div><div className="mt-4 flex flex-wrap gap-2">{booking.status === 'PENDING' && <><button onClick={() => transition(booking.id, 'ACCEPTED')} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-bold text-white"><Check size={16} /> Accept</button><button onClick={() => transition(booking.id, 'REJECTED')} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700"><X size={16} /> Reject</button></>}{booking.status === 'ACCEPTED' && <button onClick={() => transition(booking.id, 'ARRIVED')} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white">Mark arrived</button>}{booking.status === 'ARRIVED' && <button onClick={() => transition(booking.id, 'IN_PROGRESS')} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white">User onboard</button>}{booking.status === 'IN_PROGRESS' && <button onClick={() => transition(booking.id, 'COMPLETED')} className="rounded-lg bg-green-600 px-3 py-2 text-sm font-bold text-white">Complete trip</button>}</div></article>)}</div></section></>}
  </DashboardShell>;
};

export default DriverDashboardPage;
