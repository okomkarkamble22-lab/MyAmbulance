import { useEffect, useState } from 'react';
import LiveTrackingMap from '../map/LiveTrackingMap.jsx';
import { useSocket } from '../../context/SocketContext.jsx';

const AdminLiveMonitor = () => {
  const { socket, status } = useSocket();
  const [location, setLocation] = useState(null);
  useEffect(() => {
    const update = (event) => setLocation(event);
    socket.on('tracking:location', update);
    return () => socket.off('tracking:location', update);
  }, [socket]);
  return <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Live operations monitor</h2><p className="mt-1 text-sm text-neutral-500">Only authorized active-booking coordinates are shown.</p></div><span className="text-xs font-semibold text-neutral-500">{status === 'connected' ? 'Live connection active' : 'Waiting for live connection'}</span></div>{location ? <div className="mt-4"><LiveTrackingMap ambulance={[location.latitude, location.longitude]} accuracy={location.accuracy} /><p className="mt-2 text-xs text-neutral-500">Booking {location.bookingId} · updated {new Date(location.timestamp).toLocaleTimeString()}</p></div> : <p className="mt-4 rounded-xl bg-neutral-50 p-4 text-sm text-neutral-600">No active ambulance location updates received.</p>}</section>;
};

export default AdminLiveMonitor;
