import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import LiveTrackingMap from '../../components/map/LiveTrackingMap.jsx';
import { cancelBooking, getBooking } from '../../services/booking.js';
import { getBookingLocation } from '../../services/tracking.js';
import { getHospital } from '../../services/hospital.js';
import { useSocket } from '../../context/SocketContext.jsx';

const activeStatuses = ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const messageOf = (error, fallback) => error.userMessage || error.response?.data?.message || fallback;

const BookingDetailsPage = () => {
  const { bookingId } = useParams();
  const { socket, status: socketStatus } = useSocket();
  const [booking, setBooking] = useState(null);
  const [hospital, setHospital] = useState(null);
  const [location, setLocation] = useState(null);
  const [trackingError, setTrackingError] = useState('');
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    getBooking(bookingId).then(async ({ data }) => {
      if (!mounted) return;
      const nextBooking = data.data.booking;
      setBooking(nextBooking);
      setState('ready');
      if (nextBooking.destinationHospitalId) {
        try {
          const response = await getHospital(nextBooking.destinationHospitalId);
          if (mounted) setHospital(response.data.data.hospital);
        } catch { /* Hospital name/map data is supplementary to the booking. */ }
      }
    }).catch((requestError) => {
      if (!mounted) return;
      setError(messageOf(requestError, 'Booking could not be loaded.'));
      setState('error');
    });
    return () => { mounted = false; };
  }, [bookingId]);

  useEffect(() => {
    if (!booking || !activeStatuses.includes(booking.status)) return undefined;
    const handleStatus = (event) => {
      if (event.bookingId !== bookingId) return;
      setBooking((current) => ({ ...current, status: event.status, updatedAt: event.updatedAt }));
    };
    const handleLocation = (event) => {
      if (event.bookingId !== bookingId) return;
      setLocation({ latitude: event.latitude, longitude: event.longitude, accuracy: event.accuracy, recordedAt: event.timestamp, isStale: false });
      setTrackingError('');
    };
    const handleStale = (event) => { if (event.bookingId === bookingId) setLocation((current) => current ? { ...current, isStale: true } : current); };
    socket.on('booking:status', handleStatus).on('tracking:location', handleLocation).on('tracking:stale', handleStale);
    socket.emit('booking:join', bookingId, (result) => {
      if (result && !result.ok) setTrackingError(result.error || 'Live tracking access was denied.');
    });
    return () => {
      socket.emit('booking:leave', bookingId);
      socket.off('booking:status', handleStatus).off('tracking:location', handleLocation).off('tracking:stale', handleStale);
    };
  }, [booking?.status, bookingId, socket]);

  useEffect(() => {
    if (!booking || !activeStatuses.includes(booking.status) || socketStatus === 'connected') return undefined;
    let mounted = true;
    const poll = () => getBookingLocation(bookingId)
      .then(({ data }) => { if (mounted) { setLocation(data.data.location); setTrackingError(''); } })
      .catch((requestError) => { if (mounted) setTrackingError(messageOf(requestError, 'Tracking is temporarily unavailable.')); });
    poll();
    const timer = setInterval(poll, 10000);
    return () => { mounted = false; clearInterval(timer); };
  }, [booking?.status, bookingId, socketStatus]);

  const cancel = async () => {
    if (!window.confirm('Cancel this booking?')) return;
    try {
      const { data } = await cancelBooking(bookingId, 'Cancelled by User');
      setBooking(data.data.booking);
    } catch (requestError) { setError(messageOf(requestError, 'Booking could not be cancelled.')); }
  };

  const pickup = booking?.pickup?.location?.coordinates?.length === 2
    ? [booking.pickup.location.coordinates[1], booking.pickup.location.coordinates[0]] : null;
  const ambulance = location ? [location.latitude, location.longitude] : null;
  const destination = hospital?.location?.coordinates?.length === 2
    ? [hospital.location.coordinates[1], hospital.location.coordinates[0]]
    : hospital?.latitude != null && hospital?.longitude != null ? [hospital.latitude, hospital.longitude] : null;
  const connectionCopy = socketStatus === 'connected' ? 'Live connection active' : socketStatus === 'connecting' ? 'Connecting to live tracking…' : 'Polling fallback active';

  return <DashboardShell title="Booking details" eyebrow="Booking status">
    <div className="mb-4"><Link to="/patient/bookings" className="text-sm font-bold text-red-700">← Back to bookings</Link></div>
    {state === 'loading' && <Loader />}
    {state === 'error' && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
    {booking && <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-neutral-500">Booking reference</p><h2 className="mt-1 text-2xl font-bold">{booking.bookingReference}</h2></div><StatusBadge status={booking.status} /></div>
        <div className="mt-5"><LiveTrackingMap pickup={pickup} ambulance={ambulance} destination={destination} accuracy={location?.accuracy} /></div>
        <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-neutral-500">Pickup</dt><dd className="mt-1 font-semibold">{booking.pickup?.description}</dd></div><div><dt className="text-neutral-500">Destination</dt><dd className="mt-1 font-semibold">{hospital?.name || booking.destinationHospitalId}</dd></div><div><dt className="text-neutral-500">Requested type</dt><dd className="mt-1 font-semibold">{booking.requestedCategory}</dd></div><div><dt className="text-neutral-500">Created</dt><dd className="mt-1 font-semibold">{new Date(booking.createdAt).toLocaleString()}</dd></div></dl>
        {error && <p className="mt-5 text-sm text-red-700">{error}</p>}
        {['PENDING', 'ACCEPTED', 'ARRIVED'].includes(booking.status) && <button onClick={cancel} className="mt-8 rounded-lg border border-red-200 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50">Cancel booking</button>}
      </section>
      <aside className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-3"><h2 className="font-bold">Ambulance tracking</h2><span className={`h-2.5 w-2.5 rounded-full ${socketStatus === 'connected' ? 'bg-green-500' : 'bg-orange-500'}`} title={connectionCopy} /></div><p className="mt-2 text-xs font-semibold text-neutral-500">{connectionCopy}</p>
        {trackingError && <p role="alert" className="mt-3 text-sm text-red-700">{trackingError}</p>}
        {location ? <><p className={`mt-4 text-sm ${location.isStale ? 'text-orange-700' : 'text-green-700'}`}>{location.isStale ? 'Last known location is stale.' : 'Latest location received'} {new Date(location.recordedAt).toLocaleTimeString()}.</p><p className="mt-3 rounded-xl bg-neutral-50 p-4 font-mono text-sm">{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p></> : <p className="mt-4 text-sm text-neutral-500">The ambulance marker will appear after the Driver reports a real GPS location.</p>}
        <div className="mt-5 rounded-xl bg-orange-50 p-4 text-sm text-orange-800">The map uses the authorized Socket.IO feed when connected and HTTP polling as a fallback. No route or ETA is being fabricated.</div>
      </aside>
    </div>}
  </DashboardShell>;
};

export default BookingDetailsPage;
