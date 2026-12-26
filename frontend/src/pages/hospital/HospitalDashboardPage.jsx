import { useEffect, useState } from 'react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { listHospitals, updateHospital } from '../../services/hospital.js';
import { listAmbulances } from '../../services/ambulance.js';
import { listBookings } from '../../services/booking.js';
import { useSocket } from '../../context/SocketContext.jsx';

const HospitalDashboardPage = () => {
  const { socket } = useSocket();
  const [hospital, setHospital] = useState(null);
  const [ambulances, setAmbulances] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [state, setState] = useState('loading');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadBookings = async () => {
    const bookingList = await listBookings({ limit: 100 });
    setBookings(bookingList.data.data.items || []);
  };

  const load = async () => {
    try {
      const [hospitals, fleet, bookingList] = await Promise.all([
        listHospitals({ limit: 10 }),
        listAmbulances({ limit: 100 }),
        listBookings({ limit: 100 })
      ]);
      setHospital(hospitals.data.data.items?.[0] || null);
      setAmbulances(fleet.data.data.items || []);
      setBookings(bookingList.data.data.items || []);
      setState('ready');
    } catch (requestError) {
      setError(requestError.userMessage || requestError.response?.data?.message || 'Hospital workspace could not be loaded.');
      setState('error');
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const handleStatus = (event) => {
      setBookings((current) => {
        if (!current.some((item) => item.id === event.bookingId)) {
          void loadBookings().catch(() => {});
          return current;
        }
        return current.map((item) => (
          item.id === event.bookingId ? { ...item, status: event.status, updatedAt: event.updatedAt } : item
        ));
      });
    };
    const handleCreated = () => { void loadBookings().catch(() => {}); };

    socket.on('booking:status', handleStatus);
    socket.on('booking:created', handleCreated);
    return () => {
      socket.off('booking:status', handleStatus);
      socket.off('booking:created', handleCreated);
    };
  }, [socket]);

  const save = async (event) => {
    event.preventDefault();
    if (!hospital) return;
    try {
      const { data } = await updateHospital(hospital.id, {
        name: hospital.name,
        contactPhone: hospital.contactPhone,
        publicEmail: hospital.publicEmail || undefined,
        address: hospital.address,
        city: hospital.city,
        state: hospital.state,
        postalCode: hospital.postalCode,
        description: hospital.description,
        latitude: hospital.latitude,
        longitude: hospital.longitude,
        services: hospital.services || []
      });
      setHospital(data.data.hospital);
      setMessage('Hospital profile updated.');
    } catch (requestError) {
      setError(requestError.userMessage || requestError.response?.data?.message || 'Hospital profile could not be updated.');
    }
  };

  return (
    <DashboardShell title="Hospital dashboard" eyebrow="Hospital operations">
      {state === 'loading' && <Loader />}
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-[#B91C1C]">{error}</p>}
      {state === 'ready' && !hospital && (
        <p className="rounded-xl bg-[#FFF1E8] p-5 text-[#B91C1C]">No Hospital profile is associated with this account yet.</p>
      )}
      {hospital && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm text-[#525252]">Verification</p>
              <div className="mt-3"><StatusBadge status={hospital.approvalStatus} /></div>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm text-[#525252]">Fleet</p>
              <p className="mt-3 text-3xl font-bold text-[#171717]">{ambulances.length}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm text-[#525252]">Relevant bookings</p>
              <p className="mt-3 text-3xl font-bold text-[#171717]">{bookings.length}</p>
            </div>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <form onSubmit={save} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-bold text-[#171717]">Manage profile</h2>
              {['name', 'contactPhone', 'publicEmail', 'address', 'city', 'state', 'postalCode'].map((field) => (
                <label key={field} className="mt-3 block text-sm font-bold capitalize text-[#171717]">
                  {field}
                  <input
                    value={hospital[field] || ''}
                    onChange={(event) => setHospital({ ...hospital, [field]: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2"
                  />
                </label>
              ))}
              <button className="mt-5 rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-bold text-white hover:bg-[#B91C1C]">
                Save profile
              </button>
              {message && <p className="mt-3 text-sm text-[#16A34A]">{message}</p>}
            </form>
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-bold text-[#171717]">Fleet and bookings</h2>
              <div className="mt-4 grid gap-3">
                {ambulances.map((ambulance) => (
                  <div key={ambulance.id} className="rounded-xl border border-neutral-200 p-3">
                    <div className="flex justify-between gap-2">
                      <b>{ambulance.registrationNumber}</b>
                      <StatusBadge status={ambulance.availabilityStatus} />
                    </div>
                    <p className="mt-1 text-sm text-[#525252]">{ambulance.category} · {ambulance.facilities?.join(', ') || 'No facilities'}</p>
                  </div>
                ))}
                {bookings.slice(0, 8).map((booking) => (
                  <div key={booking.id} className="rounded-xl bg-[#FAFAFA] p-3 text-sm">
                    <b>{booking.bookingReference}</b>
                    <span className="ml-2"><StatusBadge status={booking.status} /></span>
                    <p className="mt-1 text-[#525252]">{booking.pickup?.description}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </DashboardShell>
  );
};

export default HospitalDashboardPage;
