import { useEffect, useMemo, useState } from 'react';
import LiveTrackingMap from '../map/LiveTrackingMap.jsx';
import { useSocket } from '../../context/SocketContext.jsx';

const TERMINAL_STATUSES = ['COMPLETED', 'CANCELLED', 'REJECTED'];

const AdminLiveMonitor = () => {
  const { socket, status } = useSocket();
  const [locationsByBooking, setLocationsByBooking] = useState({});

  useEffect(() => {
    const joinAdmin = () => socket.emit('admin:join');
    if (socket.connected) joinAdmin();

    const onLocation = (event) => {
      if (!event?.bookingId) return;
      setLocationsByBooking((current) => ({
        ...current,
        [event.bookingId]: {
          ...event,
          isStale: Boolean(event.isStale)
        }
      }));
    };

    const onStale = (event) => {
      if (!event?.bookingId) return;
      setLocationsByBooking((current) => (
        current[event.bookingId]
          ? { ...current, [event.bookingId]: { ...current[event.bookingId], isStale: true } }
          : current
      ));
    };

    const onBookingStatus = (event) => {
      if (!event?.bookingId || !TERMINAL_STATUSES.includes(event.status)) return;
      setLocationsByBooking((current) => {
        if (!current[event.bookingId]) return current;
        const next = { ...current };
        delete next[event.bookingId];
        return next;
      });
    };

    socket.on('connect', joinAdmin);
    socket.on('tracking:location', onLocation);
    socket.on('tracking:stale', onStale);
    socket.on('booking:status', onBookingStatus);

    return () => {
      socket.off('connect', joinAdmin);
      socket.off('tracking:location', onLocation);
      socket.off('tracking:stale', onStale);
      socket.off('booking:status', onBookingStatus);
    };
  }, [socket]);

  const activeEntries = useMemo(() => Object.values(locationsByBooking), [locationsByBooking]);
  const ambulanceMarkers = useMemo(
    () => activeEntries.map((entry) => ({
      id: entry.bookingId,
      position: [entry.latitude, entry.longitude],
      title: `Booking ${entry.bookingId.slice(-6)}`,
      subtitle: entry.isStale ? 'Stale coordinate' : 'Active live feed',
      accuracy: entry.accuracy,
      heading: entry.heading,
      speed: entry.speed,
      updatedAt: entry.timestamp,
      isStale: entry.isStale
    })),
    [activeEntries]
  );

  return (
    <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#171717]">Live operations monitor</h2>
          <p className="mt-1 text-sm text-[#525252]">Only authorized active-booking ambulance coordinates are shown.</p>
        </div>
        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
          status === 'connected' ? 'bg-green-50 text-[#16A34A]' : 'bg-[#FFF1E8] text-[#F97316]'
        }`}>
          <span className={`h-2 w-2 rounded-full ${status === 'connected' ? 'bg-[#16A34A]' : 'bg-[#F97316]'}`} />
          {status === 'connected' ? 'Live connection active' : 'Waiting for live connection'}
        </span>
      </div>

      {activeEntries.length > 0 ? (
        <div className="mt-4 space-y-3">
          <LiveTrackingMap ambulances={ambulanceMarkers} heightClass="h-[340px] sm:h-[400px]" ariaLabel="Admin active ambulances map" />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeEntries.map((entry) => (
              <div key={entry.bookingId} className="rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3 text-xs">
                <p className="font-bold text-[#171717]">Booking {entry.bookingId.slice(-8)}</p>
                <p className="mt-1 font-mono text-[#525252]">
                  {entry.latitude.toFixed(5)}, {entry.longitude.toFixed(5)}
                </p>
                <p className={`mt-1 font-semibold ${entry.isStale ? 'text-[#F97316]' : 'text-[#16A34A]'}`}>
                  {entry.isStale ? 'Stale' : 'Updated'} {new Date(entry.timestamp).toLocaleTimeString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-4 rounded-xl bg-[#FAFAFA] p-4 text-sm text-[#525252]">
          No active ambulance location updates received yet.
        </p>
      )}
    </section>
  );
};

export default AdminLiveMonitor;
