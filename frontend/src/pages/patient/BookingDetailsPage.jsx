import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ambulance, Clock, ShieldCheck, UserCheck } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import LiveTrackingMap from '../../components/map/LiveTrackingMap.jsx';
import { cancelBooking, getBooking, updateSimulationProgress } from '../../services/booking.js';
import { submitFeedback } from '../../services/feedback.js';
import { getHospital } from '../../services/hospital.js';
import { useSocket } from '../../context/SocketContext.jsx';
import { useBookingTracking } from '../../hooks/useBookingTracking.js';
import useRideSimulation from '../../hooks/useRideSimulation.js';
import environment from '../../config/environment.js';
import {
  calculateStraightLineDistanceKm,
  fetchRoadRoute,
  formatDistance,
  formatDuration,
  toLatLngTuple
} from '../../utils/geo.js';

const ACTIVE_STATUSES = ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const messageOf = (error, fallback) => error?.userMessage || error?.response?.data?.message || fallback;

const getRemainingSeconds = (expiresAt) => {
  if (!expiresAt) return null;
  const remaining = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000);
  return Math.max(0, remaining);
};

const BookingDetailsPage = () => {
  const { bookingId } = useParams();
  const { status: socketStatus, error: socketError } = useSocket();
  const [booking, setBooking] = useState(null);
  const [hospital, setHospital] = useState(null);
  const [roadRoute, setRoadRoute] = useState(null);
  const [dispatchNotice, setDispatchNotice] = useState('');
  const [countdown, setCountdown] = useState(null);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ rating: 5, comment: '' });
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [simulatedPosition, setSimulatedPosition] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const lastPersistedSimulation = useRef({ index: -1, at: 0 });

  useEffect(() => {
    let mounted = true;
    getBooking(bookingId)
      .then(async ({ data }) => {
        if (!mounted) return;
        const nextBooking = data.data.booking;
        setBooking(nextBooking);
        setState('ready');
        if (nextBooking.destinationHospitalDetails) {
          setHospital(nextBooking.destinationHospitalDetails);
        } else if (nextBooking.destinationHospitalId) {
          try {
            const response = await getHospital(nextBooking.destinationHospitalId);
            if (mounted) setHospital(response.data.data.hospital);
          } catch {
            // Hospital details are supplementary to the booking itself.
          }
        }
      })
      .catch((requestError) => {
        if (!mounted) return;
        setError(messageOf(requestError, 'Booking could not be loaded.'));
        setState('error');
      });
    return () => { mounted = false; };
  }, [bookingId]);

  const handleStatusChange = useCallback((event) => {
    setBooking((current) => (current ? {
      ...current,
      status: event.status || current.status,
      updatedAt: event.updatedAt || current.updatedAt,
      ...(event.dispatch ? { dispatch: event.dispatch } : {}),
      ...(event.driverDetails ? { driverDetails: event.driverDetails } : {}),
      ...(event.ambulanceDetails ? { ambulanceDetails: event.ambulanceDetails } : {}),
      ...(Object.prototype.hasOwnProperty.call(event, 'destinationHospitalDetails')
        ? { destinationHospitalDetails: event.destinationHospitalDetails }
        : {}),
      ...(event.simulation ? { simulation: event.simulation } : {}),
      ...(['estimatedDistance', 'actualDistance', 'pricePerKm', 'estimatedFare', 'finalFare', 'fareCalculatedAt'].reduce((next, key) => (event[key] != null ? { ...next, [key]: event[key] } : next), {}))
    } : current));
    if (event.status === 'ACCEPTED') {
      setDispatchNotice('Driver accepted your request! Live tracking is starting.');
    } else if (event.status === 'REJECTED') {
      setDispatchNotice('No eligible Driver is currently available for this request.');
    }
  }, []);

  const handleDispatchEvent = useCallback((event) => {
    if (event.type === 'redispatched') {
      setDispatchNotice('Previous Driver did not accept. Offering your request to the next eligible Driver…');
    } else if (event.type === 'no_driver') {
      setDispatchNotice(event.reason || 'No eligible Driver is currently available.');
    }
  }, []);

  const isActive = Boolean(booking && ACTIVE_STATUSES.includes(booking.status));
  const { location, trackingError, isStale, isPolling } = useBookingTracking({
    bookingId,
    isActive,
    onStatusChange: handleStatusChange,
    onDispatchEvent: handleDispatchEvent
  });

  // Live response countdown while waiting for Driver acceptance.
  useEffect(() => {
    const expiresAt = booking?.status === 'PENDING' ? booking?.dispatch?.expiresAt : null;
    if (!expiresAt) {
      setCountdown(null);
      return undefined;
    }
    setCountdown(getRemainingSeconds(expiresAt));
    const timer = setInterval(() => setCountdown(getRemainingSeconds(expiresAt)), 1000);
    return () => clearInterval(timer);
  }, [booking?.dispatch?.expiresAt, booking?.status]);

  const pickup = useMemo(() => toLatLngTuple(booking?.pickup?.location), [booking?.pickup?.location]);
  const ambulance = useMemo(() => toLatLngTuple(location), [location]);
  const destination = useMemo(() => toLatLngTuple(hospital?.location || hospital), [hospital]);
  // The demo belongs to the User's active booking view. It starts as soon as a
  // Driver accepts and is removed when the real booking reaches a terminal
  // state. Completed rides must remain a normal ride-summary view.
  const canRunSimulation = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(booking?.status)
    && Boolean(pickup && destination);
  const demo = useRideSimulation({
    enabled: demoMode && canRunSimulation,
    bookingId,
    pickup,
    destination
  });

  useEffect(() => {
    setDemoMode(false);
  }, [bookingId]);

  useEffect(() => {
    if (canRunSimulation) {
      setDemoMode(true);
    } else {
      setDemoMode(false);
    }
  }, [booking?.status, canRunSimulation]);

  const routeTarget = booking?.status === 'IN_PROGRESS' ? destination : pickup;
  const routeOrigin = booking?.status === 'IN_PROGRESS' ? pickup : ambulance;
  const straightLineKm = useMemo(
    () => (ambulance && routeTarget ? calculateStraightLineDistanceKm(ambulance, routeTarget) : null),
    [ambulance, routeTarget]
  );

  // Only query an external road routing API when explicitly configured by environment variable.
  useEffect(() => {
    if (booking?.status === 'IN_PROGRESS' && booking.simulation?.currentRoute?.length > 1) {
      setRoadRoute({ available: true, positions: booking.simulation.currentRoute, distanceKm: booking.simulation.totalRouteDistance, durationSeconds: 60 });
      return undefined;
    }
    if (!environment.routingApiUrl || !routeOrigin || !routeTarget) {
      setRoadRoute(null);
      return undefined;
    }
    const controller = new AbortController();
    fetchRoadRoute(routeOrigin, routeTarget, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setRoadRoute(result.available ? result : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRoadRoute(null);
      });
    return () => controller.abort();
  }, [booking?.status, booking?.simulation?.lastUpdatedAt, routeOrigin?.[0], routeOrigin?.[1], routeTarget?.[0], routeTarget?.[1]]);

  useEffect(() => {
    setSimulatedPosition(null);
    if (!roadRoute?.available || !roadRoute.positions?.length || !['ACCEPTED', 'IN_PROGRESS'].includes(booking?.status)) return undefined;
    const positions = roadRoute.positions;
    const startIndex = booking?.status === 'IN_PROGRESS' ? Math.min(booking.simulation?.currentRouteIndex || 0, positions.length - 1) : 0;
    const duration = Math.max(60000, (roadRoute.durationSeconds || 60) * 1000) * Math.max(0.05, 1 - startIndex / Math.max(1, positions.length - 1));
    const startedAt = Date.now();
    const tick = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / duration);
      const scaled = startIndex + progress * (positions.length - 1 - startIndex);
      const index = Math.min(positions.length - 2, Math.floor(scaled));
      const remainder = scaled - index;
      const from = positions[index] || positions[0];
      const to = positions[index + 1] || positions[positions.length - 1];
      setSimulatedPosition([from[0] + (to[0] - from[0]) * remainder, from[1] + (to[1] - from[1]) * remainder]);
      if (booking?.status === 'IN_PROGRESS' && (index !== lastPersistedSimulation.current.index) && Date.now() - lastPersistedSimulation.current.at >= 2000) {
        lastPersistedSimulation.current = { index, at: Date.now() };
        void updateSimulationProgress(bookingId, index).catch(() => {});
      }
      return progress >= 1;
    };
    tick();
    const timer = setInterval(() => { if (tick()) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [booking?.status, booking?.simulation?.currentRouteIndex, bookingId, roadRoute]);

  const cancel = async () => {
    if (!window.confirm('Cancel this booking?')) return;
    try {
      const { data } = await cancelBooking(bookingId, 'Cancelled by User');
      setBooking((current) => ({ ...current, ...data.data.booking }));
      setDispatchNotice('Your booking request has been cancelled.');
    } catch (requestError) {
      setError(messageOf(requestError, 'Booking could not be cancelled.'));
    }
  };

  const sendFeedback = async (event) => {
    event.preventDefault();
    try {
      await submitFeedback({ bookingId, rating: Number(feedback.rating), comment: feedback.comment });
      setFeedbackSent(true);
    } catch (requestError) {
      setError(messageOf(requestError, 'Feedback could not be submitted.'));
    }
  };

  const connectionLabel = socketStatus === 'connected'
    ? 'Live connection active'
    : socketStatus === 'reconnecting'
      ? 'Reconnecting · polling fallback active'
      : socketStatus === 'connecting'
        ? 'Connecting to live tracking…'
        : 'Live connection unavailable · polling fallback active';

  const connectionDotClass = socketStatus === 'connected'
    ? 'bg-[#16A34A]'
    : socketStatus === 'error'
      ? 'bg-[#DC2626]'
      : 'bg-[#F97316]';

  const statusHeadline = !booking ? '' : (() => {
    switch (booking.status) {
      case 'PENDING':
        return booking.dispatch?.attempt > 1
          ? `Contacting next eligible Driver (attempt #${booking.dispatch.attempt})`
          : 'Waiting for Driver acceptance…';
      case 'ACCEPTED':
        return 'Driver accepted your request and is heading to pickup';
      case 'ARRIVED':
        return 'Ambulance has arrived at pickup';
      case 'IN_PROGRESS':
  return booking.destinationHospitalId
    ? 'Trip in progress to destination hospital'
    : 'Trip in progress';
      case 'COMPLETED':
        return 'Trip completed';
      case 'REJECTED':
        return booking.dispatch?.state === 'NO_DRIVER_AVAILABLE'
          ? 'No eligible Driver available right now'
          : 'Request was declined';
      case 'CANCELLED':
        return 'Booking cancelled';
      default:
        return booking.status;
    }
  })();

  const timeline = [
    { label: 'Request submitted', done: Boolean(booking) },
    { label: 'Waiting for Driver acceptance', done: Boolean(booking && booking.status !== 'PENDING') || booking?.status === 'PENDING' },
    { label: 'Driver accepted', done: ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(booking?.status) },
    { label: 'Arrived / Onboard', done: ['ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(booking?.status) },
    { label: 'Completed', done: booking?.status === 'COMPLETED' }
  ];

  return (
    <DashboardShell title="Booking details" eyebrow="Live dispatch & tracking">
      <div className="mb-4">
        <Link to="/patient/bookings" className="text-sm font-bold text-[#B91C1C]">← Back to bookings</Link>
      </div>
      {state === 'loading' && <Loader />}
      {state === 'error' && <p role="alert" className="rounded-xl bg-red-50 p-4 text-[#B91C1C]">{error}</p>}
      {booking && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[#525252]">Booking reference</p>
                <h2 className="mt-1 text-2xl font-bold text-[#171717]">{booking.bookingReference}</h2>
              </div>
              <StatusBadge status={booking.status} />
            </div>

            <div className={`mt-4 rounded-xl border p-4 ${
              booking.status === 'REJECTED'
                ? 'border-red-200 bg-red-50 text-[#B91C1C]'
                : booking.status === 'ACCEPTED' || booking.status === 'COMPLETED'
                  ? 'border-green-200 bg-green-50 text-[#16A34A]'
                  : 'border-orange-200 bg-[#FFF1E8] text-[#B91C1C]'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-bold" data-testid="dispatch-headline">
                  {booking.status === 'PENDING' ? <Clock size={16} /> : <ShieldCheck size={16} />}
                  {statusHeadline}
                </p>
                {booking.status === 'PENDING' && countdown != null && (
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-[#B91C1C]">
                    {countdown}s
                  </span>
                )}
              </div>
              {dispatchNotice && <p className="mt-1.5 text-xs text-[#171717]">{dispatchNotice}</p>}
            </div>

            <ol className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
              {timeline.map((step) => (
                <li
                  key={step.label}
                  className={`rounded-full px-2.5 py-1 ${step.done ? 'bg-green-100 text-[#16A34A]' : 'bg-neutral-100 text-[#525252]'}`}
                >
                  {step.label}
                </li>
              ))}
            </ol>

            {(booking.driverDetails || booking.ambulanceDetails) && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {booking.driverDetails && (
                  <div className="rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#525252]">
                      <UserCheck size={14} className="text-[#16A34A]" /> Driver
                    </p>
                    <p className="mt-1 font-bold text-[#171717]">{booking.driverDetails.displayName}</p>
                    {booking.driverDetails.experienceYears != null && (
                      <p className="text-xs text-[#525252]">{booking.driverDetails.experienceYears} years experience</p>
                    )}
                  </div>
                )}
                {booking.ambulanceDetails && (
                  <div className="rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#525252]">
                      <Ambulance size={14} className="text-[#DC2626]" /> Ambulance
                    </p>
                    <p className="mt-1 font-bold text-[#171717]">{booking.ambulanceDetails.registrationNumber}</p>
                    <p className="text-xs text-[#525252]">
                      {booking.ambulanceDetails.category} · {booking.ambulanceDetails.facilities?.join(', ') || 'Standard'}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5">
              {demoMode && (
                <div className="mb-4 rounded-xl border border-orange-200 bg-[#FFF1E8] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex rounded-full bg-[#C91F1F] px-2.5 py-1 text-[10px] font-bold tracking-wide text-white">DEMO SIMULATION</span>
                      <p className="mt-2 text-sm font-bold text-[#171717]">
                        {demo.state === 'loading' ? 'Loading road routes…' : demo.stage === 'toPickup' ? 'Ambulance is coming to pickup' : demo.stage === 'arrived' ? 'Your Ambulance Has Arrived!' : demo.stage === 'toHospital' ? 'Ride in progress to the hospital' : 'Ride Completed Successfully!'}
                      </p>
                      <p className="mt-1 text-xs text-[#525252]">This is a visual demonstration, not a replay of the actual trip.</p>
                    </div>
                    <button type="button" onClick={() => setDemoMode(false)} className="rounded-lg border border-orange-300 bg-white px-3 py-2 text-xs font-bold text-[#B91C1C]">Exit simulation</button>
                  </div>
                  {demo.state === 'error' ? (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#B91C1C]">
                      <p>{demo.error}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={demo.retry} className="rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-bold text-white">Retry</button>
                        <button type="button" onClick={() => setDemoMode(false)} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-[#B91C1C]">Exit</button>
                      </div>
                    </div>
                  ) : demo.state !== 'loading' && (
                    <>
                      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white" aria-label={`Simulation progress ${Math.round(demo.progress)} percent`}><div className="h-full rounded-full bg-[#C91F1F] transition-[width] duration-100" style={{ width: `${demo.progress}%` }} /></div>
                      <div className="mt-3 grid gap-2 text-xs text-[#525252] sm:grid-cols-3">
                        <span>Status: <b className="text-[#171717]">{demo.paused ? 'Paused' : demo.stage === 'completed' ? 'Completed' : 'Running'}</b></span>
                        <span>Remaining: <b className="text-[#171717]">{demo.remainingDistance == null ? 'Loading…' : `${demo.remainingDistance.toFixed(2)} km`}</b></span>
                        <span>Estimated arrival: <b className="text-[#171717]">{demo.stage === 'completed' ? 'Arrived' : `${demo.etaSeconds}s`}</b></span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {demo.paused ? <button type="button" onClick={demo.resume} className="rounded-lg bg-[#16A34A] px-3 py-2 text-xs font-bold text-white">Resume</button> : <button type="button" onClick={demo.pause} disabled={demo.state === 'completed'} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-[#171717] disabled:opacity-50">Pause</button>}
                        <button type="button" onClick={demo.restart} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-[#171717]">Restart</button>
                      </div>
                    </>
                  )}
                </div>
              )}
              <LiveTrackingMap
                pickup={pickup}
                pickupDescription={booking.pickup?.description}
                ambulance={demoMode ? null : simulatedPosition || ambulance}
                ambulanceTitle="Assigned ambulance"
                ambulanceSubtitle={demoMode ? 'Demo route simulation' : simulatedPosition ? 'Academic route simulation' : `${booking.requestedCategory} unit`}
                destination={destination}
                destinationName={hospital?.name}
                destinationAddress={hospital?.address}
                accuracy={demoMode ? null : location?.accuracy}
                heading={demoMode ? null : location?.heading}
                speed={demoMode ? null : location?.speed}
                updatedAt={demoMode ? null : location?.recordedAt}
                isStale={demoMode ? false : isStale}
                roadRoute={demoMode ? null : roadRoute}
                demoMode={demoMode}
                demoAmbulance={demo.position}
                demoHeading={demo.heading}
                demoRoutes={demo.routes}
                followDemo={demoMode}
              />
              {simulatedPosition && !demoMode && <p className="mt-2 rounded-lg bg-orange-50 p-2 text-xs text-orange-800">Simulated movement follows the available road route for demonstration. Real Driver GPS remains separate.</p>}
            </div>

            {demoMode && demo.stage === 'completed' && (
              <section className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
                <h3 className="font-bold text-[#171717]">Ride Completed Successfully!</h3>
                <p className="mt-1 text-xs text-[#525252]">Booking values — the demo route distance is separate.</p>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-[#525252]">Booking reference</dt><dd className="font-bold text-[#171717]">{booking.bookingReference}</dd></div>
                  <div><dt className="text-[#525252]">Driver</dt><dd className="font-bold text-[#171717]">{booking.driverDetails?.displayName || 'Unavailable'}</dd></div>
                  <div><dt className="text-[#525252]">Ambulance</dt><dd className="font-bold text-[#171717]">{booking.ambulanceDetails?.registrationNumber || 'Unavailable'}</dd></div>
                  <div><dt className="text-[#525252]">Hospital</dt><dd className="font-bold text-[#171717]">{hospital?.name || booking.destinationHospitalId}</dd></div>
                  <div><dt className="text-[#525252]">Booking distance</dt><dd className="font-bold text-[#171717]">{booking.actualDistance ?? booking.estimatedDistance ?? 'Unavailable'} km</dd></div>
                  <div><dt className="text-[#525252]">Booking rate</dt><dd className="font-bold text-[#171717]">₹{booking.pricePerKm ?? 30}/km</dd></div>
                  <div className="sm:col-span-2"><dt className="text-[#525252]">Booking fare</dt><dd className="text-lg font-bold text-[#B91C1C]">₹{booking.finalFare ?? booking.estimatedFare ?? 'Unavailable'}</dd></div>
                </dl>
              </section>
            )}

            <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[#525252]">Pickup</dt>
                 <dd className="mt-1 font-semibold text-[#171717]">
                  {hospital?.name || (booking.destinationHospitalId ? 'Hospital details unavailable' : 'Not specified')}
                </dd>
              </div>
              <div>
                <dt className="text-[#525252]">Destination</dt>
                <dd className="mt-1 font-semibold text-[#171717]">
  {hospital?.name || (booking.destinationHospitalId ? 'Hospital details unavailable' : 'Not specified')}
</dd>
              </div>
              <div>
                <dt className="text-[#525252]">Requested type</dt>
                <dd className="mt-1 font-semibold text-[#171717]">{booking.requestedCategory}</dd>
              </div>
              <div>
                <dt className="text-[#525252]">Created</dt>
                <dd className="mt-1 font-semibold text-[#171717]">{new Date(booking.createdAt).toLocaleString()}</dd>
              </div>
            </dl>

            {(booking.estimatedDistance != null || booking.finalFare != null) && <section className="mt-6 rounded-xl border border-green-200 bg-green-50 p-4"><h3 className="font-bold text-[#171717]">Ride pricing</h3><div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><span>Distance: <b>{booking.actualDistance ?? booking.estimatedDistance} km</b></span><span>Rate: <b>₹{booking.pricePerKm ?? 30}/km</b></span><span>{booking.finalFare != null ? 'Final fare' : 'Estimated fare'}: <b>₹{booking.finalFare ?? booking.estimatedFare}</b></span></div></section>}

            {error && <p className="mt-5 text-sm text-[#B91C1C]">{error}</p>}
            {['PENDING', 'ACCEPTED', 'ARRIVED'].includes(booking.status) && (
              <button
                onClick={cancel}
                className="mt-8 rounded-lg border border-red-200 px-4 py-2 text-sm font-bold text-[#B91C1C] hover:bg-red-50"
              >
                Cancel booking
              </button>
            )}
            {booking.status === 'COMPLETED' && !feedbackSent && (
              <form onSubmit={sendFeedback} className="mt-6 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-4">
                <h3 className="font-bold text-[#171717]">How was your trip?</h3>
                <div className="mt-3 flex items-center gap-2"><label className="text-sm font-semibold">Rating</label><select value={feedback.rating} onChange={(event) => setFeedback({ ...feedback, rating: event.target.value })} className="rounded-lg border border-neutral-300 px-2 py-1"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
                <textarea value={feedback.comment} onChange={(event) => setFeedback({ ...feedback, comment: event.target.value })} maxLength={1000} placeholder="Optional comment" className="mt-3 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
                <button className="mt-3 rounded-lg bg-[#171717] px-4 py-2 text-sm font-bold text-white">Submit feedback</button>
              </form>
            )}
            {feedbackSent && <p className="mt-6 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-700">Thank you for your feedback.</p>}
          </section>

          <aside className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold text-[#171717]">Ambulance tracking</h2>
              <span className={`h-2.5 w-2.5 rounded-full ${connectionDotClass}`} title={connectionLabel} />
            </div>
            <p className="mt-2 text-xs font-semibold text-[#525252]" data-testid="connection-status">
              {connectionLabel}
            </p>
            {socketError && socketStatus !== 'connected' && (
              <p className="mt-2 text-xs text-[#F97316]">{socketError}</p>
            )}
            {trackingError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-[#B91C1C]">{trackingError}</p>
            )}

            {location ? (
              <div className="mt-4 space-y-3">
                <p
                  data-testid="location-freshness"
                  className={`text-sm font-medium ${isStale ? 'text-[#F97316]' : 'text-[#16A34A]'}`}
                >
                  {isStale ? 'Last known location is stale.' : 'Latest location received'}{' '}
                  {new Date(location.recordedAt).toLocaleTimeString()}.
                </p>
                <p className="rounded-xl bg-[#FAFAFA] p-4 font-mono text-sm text-[#171717]" data-testid="ambulance-coords">
                  {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs text-[#525252]">
                  <div className="rounded-lg bg-[#FAFAFA] p-2.5">
                    <span className="block text-[11px] uppercase">Accuracy</span>
                    <strong className="text-[#171717]">
                      {location.accuracy > 0 ? `±${Math.round(location.accuracy)} m` : 'N/A'}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-[#FAFAFA] p-2.5">
                    <span className="block text-[11px] uppercase">Speed</span>
                    <strong className="text-[#171717]">
                      {Number.isFinite(location.speed) && location.speed >= 0
                        ? `${(location.speed * 3.6).toFixed(1)} km/h`
                        : 'N/A'}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#525252]">
                {booking.status === 'PENDING'
                  ? 'Live Driver GPS tracking starts automatically once a Driver accepts your request.'
                  : 'The ambulance marker will appear after the Driver reports a real GPS location.'}
              </p>
            )}

            <div className="mt-5 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-4 text-xs text-[#525252]">
              <p className="font-bold text-[#171717]">Distance &amp; route</p>
              {roadRoute?.available ? (
                <div className="mt-2 space-y-1">
                  <p>Road route distance: <strong className="text-[#171717]">{formatDistance(roadRoute.distanceKm)}</strong></p>
                  <p>Estimated arrival: <strong className="text-[#171717]">{formatDuration(roadRoute.durationSeconds)}</strong></p>
                </div>
              ) : (
                <div className="mt-2 space-y-1">
                  <p>
                    Straight-line distance:{' '}
                    <strong className="text-[#171717]">{formatDistance(straightLineKm)}</strong>
                  </p>
                  <p>Road route &amp; ETA: temporarily unavailable.</p>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-xl bg-[#FFF1E8] p-4 text-xs leading-5 text-[#B91C1C]">
              {isPolling
                ? 'HTTP polling fallback is refreshing status and location every 10 seconds until Socket.IO reconnects.'
                : 'Using the authorized Socket.IO feed for instant status and location updates. HTTP polling takes over automatically if disconnected.'}
            </div>
          </aside>
        </div>
      )}
    </DashboardShell>
  );
};

export default BookingDetailsPage;
