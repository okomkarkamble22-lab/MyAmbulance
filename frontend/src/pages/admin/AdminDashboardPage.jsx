import { useEffect, useState } from 'react';
import { Activity, Ambulance, Building2, Search, Users } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import AdminLiveMonitor from '../../components/dashboard/AdminLiveMonitor.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { getAdminOverview, listAdminDrivers, listAdminUsers, updateDriverVerification, updateUserStatus } from '../../services/admin.js';
import { approveHospital, listHospitals } from '../../services/hospital.js';
import { listAmbulances, updateAmbulanceAvailability, updateAmbulanceStatus } from '../../services/ambulance.js';
import { listBookings } from '../../services/booking.js';
import { useSocket } from '../../context/SocketContext.jsx';

const messageOf = (error, fallback) => error?.userMessage || error?.response?.data?.message || fallback;

const AdminDashboardPage = () => {
  const { socket } = useSocket();
  const [overview, setOverview] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [ambulances, setAmbulances] = useState([]);
  const [bookingFilter, setBookingFilter] = useState('ALL');
  const [userQuery, setUserQuery] = useState('');
  const [driverFilter, setDriverFilter] = useState('ALL');
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');

  const load = async () => {
    setState('loading');
    try {
      const [overviewRes, hospitalsRes, driversRes, bookingsRes, usersRes, ambulancesRes] = await Promise.all([
        getAdminOverview(),
        listHospitals({ limit: 50 }),
        listAdminDrivers(),
        listBookings({ limit: 25 }),
        listAdminUsers({ limit: 50 }),
        listAmbulances({ limit: 100 })
      ]);
      setOverview(overviewRes.data.data.overview);
      setHospitals(hospitalsRes.data.data.items || []);
      setDrivers(driversRes.data.data.items || []);
      setBookings(bookingsRes.data.data.items || []);
      setUsers(usersRes.data.data.items || []);
      setAmbulances(ambulancesRes.data.data.items || []);
      setState('ready');
    } catch (requestError) {
      setError(messageOf(requestError, 'Admin dashboard could not be loaded.'));
      setState('error');
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const refreshBookingsAndOverview = () => {
      void Promise.all([getAdminOverview(), listBookings({ limit: 25 })])
        .then(([ov, bk]) => {
          setOverview(ov.data.data.overview);
          setBookings(bk.data.data.items || []);
        })
        .catch(() => {});
    };

    const handleStatus = (event) => {
      setBookings((current) => {
        if (!current.some((item) => item.id === event.bookingId)) {
          refreshBookingsAndOverview();
          return current;
        }
        return current.map((item) => (
          item.id === event.bookingId ? { ...item, status: event.status, updatedAt: event.updatedAt } : item
        ));
      });
    };

    socket.on('booking:status', handleStatus);
    socket.on('booking:created', refreshBookingsAndOverview);
    socket.on('dispatch:redispatched', refreshBookingsAndOverview);
    socket.on('dispatch:no_driver', refreshBookingsAndOverview);
    return () => {
      socket.off('booking:status', handleStatus);
      socket.off('booking:created', refreshBookingsAndOverview);
      socket.off('dispatch:redispatched', refreshBookingsAndOverview);
      socket.off('dispatch:no_driver', refreshBookingsAndOverview);
    };
  }, [socket]);

  const filteredBookings = bookings.filter((booking) => {
    switch (bookingFilter) {
      case 'PENDING': return booking.status === 'PENDING';
      case 'ACCEPTED': return ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(booking.status);
      case 'REJECTED': return booking.status === 'REJECTED';
      case 'ASSIGNED': return Boolean(booking.driverId);
      case 'UNASSIGNED': return !booking.driverId;
      default: return true;
    }
  });
  const visibleUsers = users.filter((user) => `${user.name} ${user.email} ${user.phone || ''}`.toLowerCase().includes(userQuery.toLowerCase()));
  const visibleDrivers = drivers.filter((driver) => driverFilter === 'ALL' || (driverFilter === 'PENDING' ? (driver.registrationStatus === 'PENDING' || driver.licenceVerificationStatus === 'PENDING') : driverFilter === 'APPROVED' ? driver.registrationStatus === 'APPROVED' : ['REJECTED', 'SUSPENDED'].includes(driver.registrationStatus || driver.employmentStatus)));

  const changeHospitalApproval = async (hospitalId, approvalStatus) => {
    try {
      const { data } = await approveHospital(hospitalId, approvalStatus);
      setHospitals((current) => current.map((h) => (h.id === hospitalId ? data.data.hospital : h)));
    } catch (requestError) {
      setError(messageOf(requestError, 'Hospital status could not be updated.'));
    }
  };

  const changeDriverVerification = async (driverId, payload) => {
    try {
      const { data } = await updateDriverVerification(driverId, payload);
      setDrivers((current) => current.map((d) => (d.id === driverId ? data.data.driver : d)));
    } catch (requestError) {
      setError(messageOf(requestError, 'Driver verification could not be updated.'));
    }
  };

  const changeUserStatus = async (userId, payload) => {
    try {
      const { data } = await updateUserStatus(userId, payload);
      setUsers((current) => current.map((user) => (user.id === userId || user._id === userId ? data.data.user : user)));
    } catch (requestError) {
      setError(messageOf(requestError, 'User status could not be updated.'));
    }
  };

  const changeAmbulance = async (ambulance, type, value) => {
    try {
      const response = type === 'status'
        ? await updateAmbulanceStatus(ambulance.id, value)
        : await updateAmbulanceAvailability(ambulance.id, value);
      const updated = response.data.data.ambulance;
      setAmbulances((current) => current.map((item) => (item.id === ambulance.id ? updated : item)));
    } catch (requestError) {
      setError(messageOf(requestError, 'Ambulance status could not be updated.'));
    }
  };

  return (
    <DashboardShell title="Admin dashboard" eyebrow="Operations control">
      {state === 'loading' && <Loader />}
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-[#B91C1C]">{error}</p>}

      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#DC2626] p-5 text-white">
            <Activity size={20} />
            <p className="mt-3 text-3xl font-bold">{overview.activeBookings}</p>
            <p className="text-sm text-red-100">Active bookings</p>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <Users size={20} className="text-[#DC2626]" />
            <p className="mt-3 text-3xl font-bold text-[#171717]">{overview.users}</p>
            <p className="text-sm text-[#525252]">Total users</p>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <Building2 size={20} className="text-[#DC2626]" />
            <p className="mt-3 text-3xl font-bold text-[#171717]">{overview.hospitals}</p>
            <p className="text-sm text-[#525252]">Hospitals</p>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <Ambulance size={20} className="text-[#DC2626]" />
            <p className="mt-3 text-3xl font-bold text-[#171717]">{overview.ambulances}</p>
            <p className="text-sm text-[#525252]">Ambulances</p>
          </div>
        </div>
      )}
      {overview && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Total bookings" value={overview.bookings}/><Metric label="Pending bookings" value={overview.pendingBookings}/><Metric label="Completed bookings" value={overview.completedBookings}/><Metric label="Cancelled bookings" value={overview.cancelledBookings}/><Metric label="Online drivers" value={overview.onlineDrivers}/><Metric label="Pending driver checks" value={overview.pendingDriverVerifications}/><Metric label="Pending hospitals" value={overview.pendingHospitalApprovals}/><Metric label="Available ambulances" value={ambulances.filter((item) => item.availabilityStatus === 'AVAILABLE').length}/></div>}

      <AdminLiveMonitor />

      {state === 'ready' && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-[#171717]">Hospitals</h2>
            <div className="mt-4 grid gap-3">
              {!hospitals.length && <p className="text-sm text-[#525252]">No hospitals registered.</p>}
              {hospitals.map((hospital) => (
                <div key={hospital.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#171717]">{hospital.name}</p>
                      <p className="text-xs text-[#525252]">{hospital.city}</p>
                    </div>
                    <StatusBadge status={hospital.approvalStatus} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {hospital.approvalStatus !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => changeHospitalApproval(hospital.id, 'APPROVED')}
                        className="rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Approve
                      </button>
                    )}
                    {hospital.approvalStatus === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => changeHospitalApproval(hospital.id, 'REJECTED')}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-bold text-[#B91C1C]"
                      >
                        Reject
                      </button>
                    )}
                    {hospital.approvalStatus === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => changeHospitalApproval(hospital.id, 'SUSPENDED')}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-bold text-[#B91C1C]"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-[#171717]">Drivers</h2><select value={driverFilter} onChange={(event) => setDriverFilter(event.target.value)} className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs"><option value="ALL">All drivers</option><option value="PENDING">Pending verification</option><option value="APPROVED">Approved</option><option value="REJECTED">Suspended / rejected</option></select></div>
            <div className="mt-4 grid gap-3">
              {!visibleDrivers.length && <p className="text-sm text-[#525252]">No drivers match this filter.</p>}
              {visibleDrivers.map((driver) => (
                <div key={driver.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#171717]">{driver.displayName || driver.licenceNumber || driver.id}</p>
                      <p className="text-xs text-[#525252]">{driver.user?.email || 'No email'} Â· {driver.employmentStatus}</p>
                    </div>
                    <StatusBadge status={driver.registrationStatus || driver.licenceVerificationStatus} />
                  </div>
                  {driver.rejectionReason && <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-[#B91C1C]">Rejected: {driver.rejectionReason}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {driver.registrationStatus !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => changeDriverVerification(driver.id, { registrationStatus: 'APPROVED' })}
                        className="rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Approve driver
                      </button>
                    )}
                    {driver.registrationStatus !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => {
                          const reason = window.prompt('Rejection reason (required):', driver.rejectionReason || '');
                          if (reason?.trim()) void changeDriverVerification(driver.id, { registrationStatus: 'REJECTED', rejectionReason: reason.trim() });
                        }}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-bold text-[#B91C1C]"
                      >
                        Reject with reason
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {state === 'ready' && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-[#171717]">Users</h2><label className="flex items-center gap-2 rounded-lg border border-neutral-300 px-2 py-1.5 text-xs"><Search size={14}/><input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search users" className="w-32 outline-none sm:w-48"/></label></div>
            <div className="mt-4 grid gap-2">
              {visibleUsers.map((user) => (
                <div key={user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 text-sm">
                  <div><p className="font-bold">{user.name}</p><p className="text-xs text-[#525252]">{user.role} · {user.email}</p></div>
                  <button type="button" disabled={user.role === 'ADMIN'} onClick={() => void changeUserStatus(user.id, { isActive: !user.isActive })} className="rounded-lg bg-[#171717] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40">{user.isActive ? 'Deactivate' : 'Activate'}</button>
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-[#171717]">Ambulances</h2>
            <div className="mt-4 grid gap-2">
              {ambulances.map((ambulance) => (
                <div key={ambulance.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><b>{ambulance.registrationNumber}</b><StatusBadge status={ambulance.availabilityStatus} /></div>
                  <p className="mt-1 text-xs text-[#525252]">{ambulance.category} · {ambulance.operationalStatus}</p>
                  <div className="mt-2 flex gap-2"><button type="button" onClick={() => void changeAmbulance(ambulance, 'status', ambulance.operationalStatus === 'READY' ? 'MAINTENANCE' : 'READY')} className="rounded-lg border border-neutral-300 px-2 py-1 text-xs font-bold">{ambulance.operationalStatus === 'READY' ? 'Maintenance' : 'Ready'}</button><button type="button" onClick={() => void changeAmbulance(ambulance, 'availability', ambulance.availabilityStatus === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE')} className="rounded-lg bg-[#171717] px-2 py-1 text-xs font-bold text-white">{ambulance.availabilityStatus === 'AVAILABLE' ? 'Take offline' : 'Make available'}</button></div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {state === 'ready' && (
        <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#171717]">Dispatch &amp; bookings</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Booking filters">
              {[
                ['ALL', 'All'],
                ['PENDING', 'Pending'],
                ['ACCEPTED', 'Accepted'],
                ['REJECTED', 'Rejected'],
                ['ASSIGNED', 'Assigned drivers'],
                ['UNASSIGNED', 'Unassigned']
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBookingFilter(key)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    bookingFilter === key
                      ? 'bg-[#DC2626] text-white'
                      : 'border border-neutral-200 text-[#525252] hover:border-red-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {!filteredBookings.length && <p className="text-sm text-[#525252]">No bookings match this filter.</p>}
            {filteredBookings.map((booking) => (
              <div key={booking.id} className="rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-[#171717]">{booking.bookingReference}</b>
                  <StatusBadge status={booking.status} />
                </div>
                <p className="mt-1 text-xs text-[#525252]">{booking.pickup?.description}</p>
                <p className="mt-1 text-xs text-[#525252]">
                  Driver: <strong className="text-[#171717]">
                    {booking.driverDetails?.displayName || (booking.driverId ? booking.driverId.slice(-6) : 'Unassigned')}
                  </strong>
                  {booking.dispatch?.attempt > 0 && ` · Attempt #${booking.dispatch.attempt}`}
                  {booking.dispatch?.rejectedCount > 0 && ` · ${booking.dispatch.rejectedCount} rejected`}
                  {booking.dispatch?.timedOutCount > 0 && ` · ${booking.dispatch.timedOutCount} timed out`}
                </p>
                {(booking.actualDistance != null || booking.finalFare != null || booking.simulation?.mode) && <p className="mt-1 text-xs text-[#525252]">{booking.actualDistance ?? booking.estimatedDistance ?? '—'} km · ₹{booking.finalFare ?? booking.estimatedFare ?? '—'} · {booking.simulation?.mode || 'REAL'}</p>}
              </div>
            ))}
          </div>
        </section>
      )}
    </DashboardShell>
  );
};

export default AdminDashboardPage;

const Metric = ({ label, value }) => <div className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-xs font-semibold text-[#525252]">{label}</p><p className="mt-2 text-2xl font-bold text-[#171717]">{value ?? 0}</p></div>;
