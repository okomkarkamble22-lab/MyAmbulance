import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BellRing, Check, Clock, LocateFixed, Phone, Radio, ShieldAlert, X } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import LiveTrackingMap from '../../components/map/LiveTrackingMap.jsx';
import { getDriverProfile } from '../../services/driver.js';
import { updateAmbulanceAvailability } from '../../services/ambulance.js';
import { acceptBooking, listBookings, rejectBooking, updateBookingStatus } from '../../services/booking.js';
import { getHospital } from '../../services/hospital.js';
import { useSocket } from '../../context/SocketContext.jsx';
import { useDriverLocationSharing } from '../../hooks/useDriverLocationSharing.js';
import { toLatLngTuple } from '../../utils/geo.js';

const ACTIVE_TRIP_STATUSES = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const messageOf = (error, fallback) => error?.userMessage || error?.response?.data?.message || fallback;

const getRemainingSeconds = (expiresAt) => {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
};

const DriverDashboardPage = () => {
  const { socket, status: socketStatus } = useSocket();
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [liveOffers, setLiveOffers] = useState({});
  const [destinationHospital, setDestinationHospital] = useState(null);
  const [busyBookingId, setBusyBookingId] = useState(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const [changingAvailability, setChangingAvailability] = useState(false);
  const online = profile?.assignedAmbulance?.availabilityStatus === 'AVAILABLE';
  const toggleAvailability = async () => {
    setChangingAvailability(true);
    try {
      await updateAmbulanceAvailability(profile.assignedAmbulance.id, online ? 'UNAVAILABLE' : 'AVAILABLE');
      setProfile((await getDriverProfile()).data.data.driver);
      setError('');
    } catch (err) {
      setError(messageOf(err, 'Availability could not be updated.'));
    } finally {
      setChangingAvailability(false);
    }
  };

  const loadBookings = useCallback(async () => {
    const response = await listBookings({ limit: 100 });
    setBookings(response.data.data.items || []);
  }, []);

  const load = async () => {
    setState('loading');
    try {
      const [driver, booking] = await Promise.all([getDriverProfile(), listBookings({ limit: 100 })]);
      setProfile(driver.data.data.driver);
      setBookings(booking.data.data.items || []);
      setState('ready');
    } catch (requestError) {
      setError(messageOf(requestError, 'Driver workspace could not be loaded.'));
      setState('error');
    }
  };

  useEffect(() => { load(); }, []);

  // Tick every second only when a pending offer with an expiry timer is visible.
  const hasPendingOffer = useMemo(
    () => bookings.some((item) => item.status === 'PENDING' && item.dispatch?.expiresAt)
      || Object.values(liveOffers).some((offer) => offer.expiresAt),
    [bookings, liveOffers]
  );

  useEffect(() => {
    if (!hasPendingOffer) return undefined;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasPendingOffer]);

  // Real-time dispatch offers, cancellations, status updates, and reconnect recovery.
  useEffect(() => {
    const handleOffer = (offer) => {
      if (!offer?.bookingId) return;
      setLiveOffers((current) => ({ ...current, [offer.bookingId]: offer }));
      void loadBookings().catch(() => {});
    };

    const handleOfferClosed = (event) => {
      if (!event?.bookingId) return;
      setLiveOffers((current) => {
        if (!current[event.bookingId]) return current;
        const next = { ...current };
        delete next[event.bookingId];
        return next;
      });
      void loadBookings().catch(() => {});
    };

    const handleStatus = (event) => {
      if (event.status !== 'PENDING') {
        setLiveOffers((current) => {
          if (!current[event.bookingId]) return current;
          const next = { ...current };
          delete next[event.bookingId];
          return next;
        });
      }
      setBookings((current) => {
        const exists = current.some((item) => item.id === event.bookingId);
        if (!exists) {
          void loadBookings().catch(() => {});
          return current;
        }
        return current.map((item) => (
          item.id === event.bookingId ? {
            ...item,
            status: event.status,
            updatedAt: event.updatedAt,
            ...(event.dispatch ? { dispatch: event.dispatch } : {})
          } : item
        ));
      });
    };

    const handleCreated = () => { void loadBookings().catch(() => {}); };
    const handleReconnect = () => { void loadBookings().catch(() => {}); };

    socket.on('dispatch:offer', handleOffer);
    socket.on('dispatch:offer:closed', handleOfferClosed);
    socket.on('booking:status', handleStatus);
    socket.on('booking:created', handleCreated);
    socket.on('connect', handleReconnect);
    return () => {
      socket.off('dispatch:offer', handleOffer);
      socket.off('dispatch:offer:closed', handleOfferClosed);
      socket.off('booking:status', handleStatus);
      socket.off('booking:created', handleCreated);
      socket.off('connect', handleReconnect);
    };
  }, [loadBookings, socket]);

  const active = useMemo(
    () => bookings.find((item) => ACTIVE_TRIP_STATUSES.includes(item.status)) || null,
    [bookings]
  );

  const pendingOffers = useMemo(() => {
    const byId = new Map();
    for (const booking of bookings) {
      if (booking.status === 'PENDING') {
        const offer = liveOffers[booking.id];
        byId.set(booking.id, {
          bookingId: booking.id,
          bookingReference: booking.bookingReference,
          pickup: offer?.pickup || booking.pickup,
          destinationHospital: offer?.destinationHospital || booking.destinationHospitalDetails || null,
          distanceKm: offer?.distanceKm ?? booking.distanceKm ?? null,
          requestedCategory: offer?.requestedCategory || booking.requestedCategory,
          requiredFacilities: offer?.requiredFacilities || booking.requiredFacilities || [],
          offeredAt: offer?.offeredAt || booking.dispatch?.offeredAt || booking.createdAt,
          expiresAt: offer?.expiresAt || booking.dispatch?.expiresAt || null
        });
      }
    }
    for (const [bookingId, offer] of Object.entries(liveOffers)) {
      if (!byId.has(bookingId)) byId.set(bookingId, offer);
    }
    return [...byId.values()];
  }, [bookings, liveOffers]);

  // Load destination hospital coordinates for the active trip map.
  useEffect(() => {
    if (!active?.destinationHospitalId) {
      setDestinationHospital(null);
      return undefined;
    }
    if (active.destinationHospitalDetails) {
      setDestinationHospital(active.destinationHospitalDetails);
      return undefined;
    }
    let mounted = true;
    getHospital(active.destinationHospitalId)
      .then(({ data }) => { if (mounted) setDestinationHospital(data.data.hospital); })
      .catch(() => { if (mounted) setDestinationHospital(null); });
    return () => { mounted = false; };
  }, [active?.destinationHospitalDetails, active?.destinationHospitalId]);

  const {
    currentPosition,
    gpsError,
    sharingState,
    lastReportedAt,
    accuracyWarning,
    isTabHidden,
    reportOnce
  } = useDriverLocationSharing({
    activeBooking: active,
    available: online && !pendingOffers.length,
    ambulanceId: profile?.assignedAmbulance?.id || null,
    ambulanceAvailable: Boolean(
      profile?.assignedAmbulance?.isActive
      && profile?.assignedAmbulance?.operationalStatus === 'READY'
      && profile?.assignedAmbulance?.availabilityStatus === 'AVAILABLE'
    )
  });

  const transition = async (bookingId, nextStatus) => {
    setBusyBookingId(bookingId);
    try {
      const response = nextStatus === 'ACCEPTED'
        ? await acceptBooking(bookingId)
        : nextStatus === 'REJECTED'
          ? await rejectBooking(bookingId, 'Driver unavailable')
          : await updateBookingStatus(bookingId, nextStatus);

      setLiveOffers((current) => {
        if (!current[bookingId]) return current;
        const next = { ...current };
        delete next[bookingId];
        return next;
      });

      const updated = response.data.data.booking;
      if (nextStatus === 'REJECTED') {
        // The booking may have been reassigned to another Driver; reload driver's scoped list.
        await loadBookings();
      } else if (updated) {
        setBookings((current) => current.map((item) => (item.id === bookingId ? updated : item)));
      }
      setProfile((await getDriverProfile()).data.data.driver);
      setError('');
    } catch (requestError) {
      setError(messageOf(requestError, 'Booking update failed.'));
      await loadBookings().catch(() => {});
    } finally {
      setBusyBookingId(null);
    }
  };

  const pickup = toLatLngTuple(active?.pickup?.location);
  const destination = toLatLngTuple(destinationHospital?.location || destinationHospital);
  const driverCoords = toLatLngTuple(currentPosition);

  const sharingLabel = !active
    ? (online ? 'Online for dispatch' : 'Waiting for active trip')
    : sharingState === 'active'
      ? 'Sharing live GPS (Socket.IO)'
      : sharingState === 'fallback'
        ? 'Sharing GPS (HTTP fallback)'
        : sharingState === 'error'
          ? 'GPS sharing interrupted'
          : 'Starting GPS sharing…';

  const historyBookings = useMemo(
    () => bookings.filter((item) => item.status !== 'PENDING'),
    [bookings]
  );
  const performance = profile?.performance || {};
  const expiryWarnings = [
    ['Driving licence', profile?.licence?.expiryDate],
    ['Insurance', profile?.vehicle?.insuranceExpiryDate]
  ].filter(([, value]) => value && (new Date(value).getTime() - Date.now()) / 86400000 <= 30);

  return (
    <DashboardShell title="Driver dashboard" eyebrow="Driver dispatch">
      {state === 'loading' && <Loader />}
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-[#B91C1C]">{error}</p>}
      {gpsError && (
        <p role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-orange-200 bg-[#FFF1E8] p-4 text-sm text-[#B91C1C]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#F97316]" />
          <span>{gpsError}</span>
        </p>
      )}
      {accuracyWarning && (
        <p className="mb-5 rounded-xl border border-orange-200 bg-[#FFF1E8] p-3 text-xs font-medium text-[#B91C1C]">
          {accuracyWarning}
        </p>
      )}
      {isTabHidden && active && (
        <p className="mb-5 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3 text-xs text-[#525252]">
          Tab is in the background. Some browsers pause or throttle GPS updates while inactive.
        </p>
      )}

      {profile && (
        <>
          {(profile.registrationStatus === 'REJECTED' || profile.correctionRequest) && <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-[#B91C1C]"><b>Registration needs attention.</b><p className="mt-1">{profile.rejectionReason || profile.correctionRequest}</p></div>}
          {expiryWarnings.length > 0 && <div className="mb-5 rounded-xl border border-orange-200 bg-[#FFF1E8] p-4 text-sm text-[#B91C1C]"><b>Document expiry alert</b><p className="mt-1">{expiryWarnings.map(([label, value]) => `${label} expires ${new Date(value).toLocaleDateString()}`).join(' · ')}. Renew before going online.</p></div>}
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[['Total trips', performance.totalTrips], ['Completed', performance.completedTrips], ['Cancelled', performance.cancelledTrips], ['Average rating', performance.averageRating ?? 'No reviews']].map(([label, value]) => <div key={label} className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-xs font-semibold text-[#525252]">{label}</p><p className="mt-2 text-2xl font-bold text-[#171717]">{value}</p></div>)}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl bg-[#DC2626] p-5 text-white">
              <p className="text-sm text-red-100">Driver verification</p>
              <div className="mt-3"><StatusBadge status={profile.licenceVerificationStatus} /></div>
              <p className="mt-3 text-sm">{profile.employmentStatus}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm text-[#525252]">Assigned ambulance</p>
              <p className="mt-3 text-lg font-bold text-[#171717]">{profile.assignedAmbulance?.registrationNumber || 'Not assigned'}</p>
              <p className="mt-1 text-sm text-[#525252]">{profile.assignedAmbulance?.category || 'No vehicle'}</p>
              {profile.assignedAmbulance && <button type="button" onClick={toggleAvailability}
                disabled={changingAvailability || !!active || pendingOffers.length > 0 || expiryWarnings.length > 0 || profile.registrationStatus === 'REJECTED'}
                className="mt-3 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50">
                {active || pendingOffers.length ? 'Reserved for trip' : online ? 'Go offline' : 'Go online and share location'}
              </button>}
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm text-[#525252]">Location sharing</p>
              <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-[#171717]" data-testid="driver-sharing-status">
                <Radio
                  size={16}
                  className={
                    active && sharingState === 'active'
                      ? 'text-[#16A34A]'
                      : active && sharingState === 'fallback'
                        ? 'text-[#F97316]'
                        : active && sharingState === 'error'
                          ? 'text-[#DC2626]'
                          : 'text-neutral-400'
                  }
                />
                {sharingLabel}
              </p>
              {lastReportedAt && (
                <p className="mt-1 text-xs text-[#525252]">Last sent {new Date(lastReportedAt).toLocaleTimeString()}</p>
              )}
              <button
                onClick={reportOnce}
                disabled={!active && !online}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-[#B91C1C] disabled:opacity-50"
              >
                <LocateFixed size={16} /> Report once
              </button>
            </div>
          </div>
          {active && <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4"><div className="flex items-center gap-2 text-sm font-bold text-[#B91C1C]"><ShieldAlert size={18}/>Emergency assistance during this trip</div><a href="tel:108" className="inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-3 py-2 text-sm font-bold text-white"><Phone size={16}/>Call 108</a></div>}

          {pendingOffers.length > 0 && (
            <section className="mt-6 space-y-4" aria-label="Incoming ambulance requests">
              {pendingOffers.map((offer) => {
                void nowTick;
                const remaining = getRemainingSeconds(offer.expiresAt);
                const isBusy = busyBookingId === offer.bookingId;
                return (
                  <article
                    key={offer.bookingId}
                    data-testid="incoming-request-card"
                    className="rounded-2xl border-2 border-[#DC2626] bg-[#FFF1E8]/60 p-5 shadow-md"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2 text-[#B91C1C]">
                        <BellRing size={20} />
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide">Incoming ambulance request</p>
                          <h2 className="text-lg font-bold text-[#171717]">{offer.bookingReference}</h2>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {remaining != null && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-mono text-xs font-bold text-[#B91C1C] shadow-sm">
                            <Clock size={13} /> {remaining}s left
                          </span>
                        )}
                        <StatusBadge status="PENDING" />
                      </div>
                    </div>

                    <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <dt className="text-xs text-[#525252]">Pickup address</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">{offer.pickup?.description}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#525252]">Destination hospital</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">
                          {offer.destinationHospital?.name || 'Not specified'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#525252]">Ambulance category</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">{offer.requestedCategory}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#525252]">Straight-line distance</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">
                          {offer.distanceKm != null ? `${offer.distanceKm} km away` : 'Unavailable'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#525252]">Required facilities</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">
                          {offer.requiredFacilities?.length ? offer.requiredFacilities.join(', ') : 'Standard'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#525252]">Requested at</dt>
                        <dd className="mt-0.5 font-semibold text-[#171717]">
                          {offer.offeredAt ? new Date(offer.offeredAt).toLocaleTimeString() : 'Just now'}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5 flex flex-wrap gap-3">
                      <button
                        disabled={isBusy}
                        onClick={() => transition(offer.bookingId, 'ACCEPTED')}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-60"
                      >
                        <Check size={16} /> {isBusy ? 'Processing…' : 'Accept'}
                      </button>
                      <button
                        disabled={isBusy}
                        onClick={() => transition(offer.bookingId, 'REJECTED')}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-5 py-2.5 text-sm font-bold text-[#B91C1C] hover:bg-red-50 disabled:opacity-60"
                      >
                        <X size={16} /> Reject
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {active && (
            <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[#171717]">Active trip map</h2>
                  <p className="mt-1 text-sm text-[#525252]">
                    {destinationHospital?.name ? `Destination: ${destinationHospital.name}` : 'GPS sharing runs only while this trip is active.'}
                  </p>
                </div>
                <StatusBadge status={active.status} />
              </div>
              <LiveTrackingMap
                pickup={pickup}
                pickupDescription={active.pickup?.description}
                ambulance={driverCoords}
                ambulanceTitle={profile.assignedAmbulance?.registrationNumber || 'Your ambulance'}
                ambulanceSubtitle={socketStatus === 'connected' ? 'Live GPS' : 'HTTP fallback'}
                destination={destination}
                destinationName={destinationHospital?.name}
                destinationAddress={destinationHospital?.address}
                accuracy={currentPosition?.accuracy}
                heading={currentPosition?.heading}
                speed={currentPosition?.speed}
                updatedAt={currentPosition?.recordedAt}
                heightClass="h-[320px] sm:h-[380px]"
              />
            </section>
          )}

          <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold text-[#171717]">Active &amp; recent trips</h2>
            <p className="mt-1 text-sm text-[#525252]">Only bookings assigned to this Driver are returned by the backend.</p>
            <div className="mt-5 grid gap-3">
              {!historyBookings.length && (
                <p className="rounded-xl bg-[#FAFAFA] p-5 text-sm text-[#525252]">No active or completed trips yet.</p>
              )}
              {historyBookings.map((booking) => (
                <article key={booking.id} className="rounded-xl border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#171717]">{booking.bookingReference}</p>
                      <p className="mt-1 text-sm text-[#525252]">Pickup: {booking.pickup?.description}</p>
                    </div>
                    <StatusBadge status={booking.status} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {booking.status === 'ACCEPTED' && (
                      <button
                        disabled={busyBookingId === booking.id}
                        onClick={() => transition(booking.id, 'ARRIVED')}
                        className="rounded-lg bg-[#DC2626] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                      >
                        Mark arrived
                      </button>
                    )}
                    {booking.status === 'ARRIVED' && (
                      <button
                        disabled={busyBookingId === booking.id}
                        onClick={() => transition(booking.id, 'IN_PROGRESS')}
                        className="rounded-lg bg-[#DC2626] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                      >
                        User onboard
                      </button>
                    )}
                    {booking.status === 'IN_PROGRESS' && (
                      <button
                        disabled={busyBookingId === booking.id}
                        onClick={() => transition(booking.id, 'COMPLETED')}
                        className="rounded-lg bg-[#16A34A] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                      >
                        Complete trip
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </DashboardShell>
  );
};

export default DriverDashboardPage;
