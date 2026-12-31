import { useEffect, useState } from 'react';
import { Activity, Ambulance, Building2, Users } from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import AdminLiveMonitor from '../../components/dashboard/AdminLiveMonitor.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { getAdminOverview, listAdminDrivers, listAdminUsers, updateDriverVerification, updateUserStatus } from '../../services/admin.js';
import { approveHospital, listHospitals } from '../../services/hospital.js';
import {
  listAmbulances,
  createAmbulance,
  updateAmbulance,
  activateAmbulance,
  deactivateAmbulance,
  deleteAmbulance,
  updateAmbulanceStatus,
  updateAmbulanceAvailability
} from '../../services/ambulance.js';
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
  const [fleetSearch, setFleetSearch] = useState('');
  const [fleetCategory, setFleetCategory] = useState('');
  const [fleetStatus, setFleetStatus] = useState('');
  const [fleetAvailability, setFleetAvailability] = useState('');
  const [fleetHospital, setFleetHospital] = useState('');
  const [fleetLoading, setFleetLoading] = useState(false);
  const [fleetError, setFleetError] = useState('');
  const [fleetMessage, setFleetMessage] = useState('');
  const [editingAmbulance, setEditingAmbulance] = useState(null);
  const [showAmbulanceForm, setShowAmbulanceForm] = useState(false);

  const emptyAmbulanceForm = {
    registrationNumber: '',
    hospitalId: '',
    category: 'BASIC',
    assignedDriver: '',
    vehicleModel: '',
    manufacturer: '',
    manufacturingYear: '',
    seatingCapacity: '',
    facilities: [],
    description: ''
  };

  const [ambulanceForm, setAmbulanceForm] = useState(emptyAmbulanceForm);
  const [fleetSaving, setFleetSaving] = useState(false);
  const [bookingFilter, setBookingFilter] = useState('ALL');
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');

  const loadFleet = async (filters = {}) => {
  try {
    setFleetLoading(true);
    setFleetError('');

    const { data } = await listAmbulances({
      limit: 100,
      ...filters
    });

    setAmbulances(data.data.items || []);
  } catch (requestError) {
    setFleetError(
      requestError.userMessage ||
      requestError.response?.data?.message ||
      'Could not load ambulance fleet.'
    );
  } finally {
    setFleetLoading(false);
  }
};
  const load = async () => {
  setState('loading');

  try {
    const [
      overviewRes,
      hospitalsRes,
      driversRes,
      bookingsRes,
      usersRes
    ] = await Promise.all([
      getAdminOverview(),
      listHospitals({ limit: 50 }),
      listAdminDrivers(),
      listBookings({ limit: 25 }),
      listAdminUsers({ limit: 50 })
    ]);

    setOverview(overviewRes.data.data.overview);
    setHospitals(hospitalsRes.data.data.items || []);
    setDrivers(driversRes.data.data.items || []);
    setBookings(bookingsRes.data.data.items || []);
    setUsers(usersRes.data.data.items || []);

    await loadFleet();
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
const saveAmbulance = async (event) => {
  event.preventDefault();
  try {
    setFleetSaving(true);
    setFleetError('');
    setFleetMessage('');

    const payload = {
      registrationNumber: ambulanceForm.registrationNumber.trim(),
      category: ambulanceForm.category,
      facilities: ambulanceForm.facilities,
      assignedDriver: ambulanceForm.assignedDriver || null,
      ...(ambulanceForm.vehicleModel.trim() && {
        vehicleModel: ambulanceForm.vehicleModel.trim()
      }),
      ...(ambulanceForm.manufacturer.trim() && {
        manufacturer: ambulanceForm.manufacturer.trim()
      }),
      ...(ambulanceForm.description.trim() && {
        description: ambulanceForm.description.trim()
      }),
      ...(ambulanceForm.manufacturingYear !== '' && {
        manufacturingYear: Number(ambulanceForm.manufacturingYear)
      }),
      ...(ambulanceForm.seatingCapacity !== '' && {
        seatingCapacity: Number(ambulanceForm.seatingCapacity)
      })
    };

    if (editingAmbulance) {
      payload.hospitalId = ambulanceForm.hospitalId;
      await updateAmbulance(editingAmbulance.id, payload);
      setFleetMessage('Ambulance updated successfully.');
    } else {
      payload.hospitalId = ambulanceForm.hospitalId;
      await createAmbulance(payload);
      setFleetMessage('Ambulance registered successfully.');
    }

    setAmbulanceForm(emptyAmbulanceForm);
    setEditingAmbulance(null);
    setShowAmbulanceForm(false);
    await loadFleet();
  } catch (requestError) {
    setFleetError(
      requestError.userMessage ||
      requestError.response?.data?.message ||
      'Ambulance could not be saved.'
    );
  } finally {
    setFleetSaving(false);
  }
};
 const editAmbulance = (ambulance) => {
  setShowAmbulanceForm(true);
  setEditingAmbulance(ambulance);

  setAmbulanceForm({
    registrationNumber: ambulance.registrationNumber || '',
    hospitalId: ambulance.hospitalId || '',
    category: ambulance.category || 'BASIC',
    assignedDriver: ambulance.assignedDriverId || '',
    vehicleModel: ambulance.vehicleModel || '',
    manufacturer: ambulance.manufacturer || '',
    manufacturingYear: ambulance.manufacturingYear || '',
    seatingCapacity: ambulance.seatingCapacity || '',
    facilities: ambulance.facilities || [],
    description: ambulance.description || ''
  });

  setFleetMessage('');
  setFleetError('');
};

const toggleAmbulanceActivation = async (ambulance) => {
  try {
    setFleetError('');
    setFleetMessage('');

    if (ambulance.isActive) {
      await deactivateAmbulance(ambulance.id);
      setFleetMessage('Ambulance deactivated.');
    } else {
      await activateAmbulance(ambulance.id);
      setFleetMessage('Ambulance activated.');
    }

    await loadFleet();
  } catch (requestError) {
    setFleetError(
      requestError.userMessage ||
      requestError.response?.data?.message ||
      'Could not update ambulance activation.'
    );
  }
};
 const permanentlyDeleteAmbulance = async (ambulance) => {
  const confirmed = window.confirm(
    `Permanently delete ambulance ${ambulance.registrationNumber}? This action cannot be undone.`
  );

  if (!confirmed) return;

  try {
    setFleetError('');
    setFleetMessage('');

    await deleteAmbulance(ambulance.id);

    setFleetMessage(
      `Ambulance ${ambulance.registrationNumber} permanently deleted.`
    );

    await loadFleet();
  } catch (requestError) {
    setFleetError(
      requestError.userMessage ||
      requestError.response?.data?.message ||
      'Could not permanently delete ambulance.'
    );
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
            <h2 className="text-lg font-bold text-[#171717]">Drivers</h2>
            <div className="mt-4 grid gap-3">
              {!drivers.length && <p className="text-sm text-[#525252]">No drivers registered.</p>}
              {drivers.map((driver) => (
                <div key={driver.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#171717]">{driver.displayName || driver.licenceNumber || driver.id}</p>
                      <p className="text-xs text-[#525252]">{driver.employmentStatus}</p>
                    </div>
                    <StatusBadge status={driver.licenceVerificationStatus} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {driver.licenceVerificationStatus !== 'VERIFIED' && (
                      <button
                        type="button"
                        onClick={() => changeDriverVerification(driver.id, { licenceVerificationStatus: 'VERIFIED' })}
                        className="rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Verify licence
                      </button>
                    )}
                    {driver.licenceVerificationStatus === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => changeDriverVerification(driver.id, { licenceVerificationStatus: 'REJECTED' })}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-bold text-[#B91C1C]"
                      >
                        Reject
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
            <h2 className="text-lg font-bold text-[#171717]">Users</h2>
            <div className="mt-4 grid gap-2">
              {users.map((user) => (
                <div key={user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 text-sm">
                  <div><p className="font-bold">{user.name}</p><p className="text-xs text-[#525252]">{user.role} Â· {user.email}</p></div>
                  <button type="button" disabled={user.role === 'ADMIN'} onClick={() => void changeUserStatus(user.id, { isActive: !user.isActive })} className="rounded-lg bg-[#171717] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40">{user.isActive ? 'Deactivate' : 'Activate'}</button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

            {state === 'ready' && (
  <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-[#171717]">Ambulance Fleet Management</h2>
        <p className="mt-1 text-sm text-[#525252]">
          Register, search and manage ambulances across hospitals.
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
  setEditingAmbulance(null);
  setAmbulanceForm(emptyAmbulanceForm);
  setFleetError('');
  setFleetMessage('');
  setShowAmbulanceForm(true);
}}
        className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-bold text-white"
      >
        + Register ambulance
      </button>
    </div>

    {fleetError && (
      <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
        {fleetError}
      </p>
    )}

    {fleetMessage && (
      <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
        {fleetMessage}
      </p>
    )}

    <form
      onSubmit={(event) => {
        event.preventDefault();
        loadFleet({
          registrationNumber: fleetSearch || undefined,
          category: fleetCategory || undefined,
          operationalStatus: fleetStatus || undefined,
          availabilityStatus: fleetAvailability || undefined,
          hospitalId: fleetHospital || undefined
        });
      }}
      className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-6"
    >
      <input
        value={fleetSearch}
        onChange={(event) => setFleetSearch(event.target.value)}
        placeholder="Search registration number"
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      />

      <select
        value={fleetCategory}
        onChange={(event) => setFleetCategory(event.target.value)}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      >
        <option value="">All categories</option>
        {['BASIC', 'BLS', 'ALS', 'ICU'].map((value) => (
          <option key={value} value={value}>{value}</option>
        ))}
      </select>

      <select
        value={fleetStatus}
        onChange={(event) => setFleetStatus(event.target.value)}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      >
        <option value="">All operational statuses</option>
        {['READY', 'OUT_OF_SERVICE', 'MAINTENANCE'].map((value) => (
          <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>
        ))}
      </select>

      <select
        value={fleetAvailability}
        onChange={(event) => setFleetAvailability(event.target.value)}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      >
        <option value="">All availability</option>
        {['AVAILABLE', 'UNAVAILABLE', 'RESERVED'].map((value) => (
          <option key={value} value={value}>{value}</option>
        ))}
      </select>
            <select
        value={fleetHospital}
        onChange={(event) => setFleetHospital(event.target.value)}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      >
        <option value="">All hospitals</option>
        {hospitals.map((hospital) => (
          <option key={hospital.id} value={hospital.id}>
            {hospital.name}
          </option>
        ))}
      </select>

      <button
        type="submit"
        className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-bold text-white"
      >
        Apply filters
      </button>
    </form>

   {showAmbulanceForm ? (
      <form onSubmit={saveAmbulance} className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
        <h3 className="text-lg font-bold text-[#171717]">
          {editingAmbulance ? 'Edit ambulance' : 'Register new ambulance'}
        </h3>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold">
            Registration number *
            <input
              required
              value={ambulanceForm.registrationNumber}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, registrationNumber: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold">
            Hospital *
            <select
              required
              value={ambulanceForm.hospitalId}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, hospitalId: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            >
              <option value="">Select hospital</option>
              {hospitals.filter((hospital) => hospital.approvalStatus === 'APPROVED').map((hospital) => (
                <option key={hospital.id} value={hospital.id}>{hospital.name}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-semibold">
            Category *
            <select
              required
              value={ambulanceForm.category}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, category: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            >
              {['BASIC', 'BLS', 'ALS', 'ICU'].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-semibold">
            Vehicle model
            <input
              value={ambulanceForm.vehicleModel}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, vehicleModel: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold">
            Manufacturer
            <input
              value={ambulanceForm.manufacturer}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, manufacturer: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold">
            Manufacturing year
            <input
              type="number"
              min="1900"
              max={new Date().getFullYear()}
              value={ambulanceForm.manufacturingYear}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, manufacturingYear: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold">
            Seating capacity
            <input
              type="number"
              min="1"
              step="1"
              value={ambulanceForm.seatingCapacity}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, seatingCapacity: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold">
            Assigned driver
            <select
              value={ambulanceForm.assignedDriver}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, assignedDriver: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
            >
              <option value="">No driver assigned</option>
              {drivers.filter((driver) =>
                driver.licenceVerificationStatus === 'VERIFIED' &&
                driver.employmentStatus === 'ACTIVE' &&
                (!driver.assignedAmbulance || driver.id === ambulanceForm.assignedDriver)
              ).map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.displayName || driver.id}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">
            Description
            <textarea
              maxLength={1000}
              value={ambulanceForm.description}
              onChange={(event) => setAmbulanceForm({ ...ambulanceForm, description: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
              rows={2}
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-4">
          {['OXYGEN', 'VENTILATOR'].map((facility) => (
            <label key={facility} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ambulanceForm.facilities.includes(facility)}
                onChange={(event) => {
                  const facilities = event.target.checked
                    ? [...ambulanceForm.facilities, facility]
                    : ambulanceForm.facilities.filter((item) => item !== facility);
                  setAmbulanceForm({ ...ambulanceForm, facilities });
                }}
              />
              {facility}
            </label>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={fleetSaving}
            className="rounded-lg bg-[#DC2626] px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {fleetSaving ? 'Saving...' : editingAmbulance ? 'Save changes' : 'Register ambulance'}
          </button>

          <button
            type="button"
            onClick={() => {
  setEditingAmbulance(null);
  setAmbulanceForm(emptyAmbulanceForm);
  setShowAmbulanceForm(false);
}}
            className="rounded-lg border border-neutral-300 px-5 py-2 text-sm font-bold"
          >
            Cancel
          </button>
        </div>
      </form>
    ) : null}

    <div className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-bold text-[#171717]">Registered ambulances</h3>
        <button
          type="button"
          onClick={() => loadFleet()}
          className="text-sm font-semibold text-[#DC2626]"
        >
          Refresh fleet
        </button>
      </div>

      {fleetLoading && <p className="py-4 text-sm text-[#525252]">Loading fleet...</p>}

      {!fleetLoading && ambulances.length === 0 && (
        <p className="rounded-lg bg-neutral-50 p-4 text-sm text-[#525252]">
          No ambulances found.
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {ambulances.map((ambulance) => (
          <article key={ambulance.id} className="rounded-xl border border-neutral-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-[#171717]">{ambulance.registrationNumber}</h4>
                <p className="text-xs text-[#525252]">
                  {ambulance.hospital?.name || 'Hospital'} Â· {ambulance.category}
                </p>
              </div>
              <StatusBadge status={ambulance.availabilityStatus} />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <p>Operational: <strong>{ambulance.operationalStatus}</strong></p>
              <p>Active: <strong>{ambulance.isActive ? 'Yes' : 'No'}</strong></p>
              <p>Model: {ambulance.vehicleModel || 'Not specified'}</p>
              <p>Driver ID: {ambulance.assignedDriverId || 'Unassigned'}</p>
            </div>

            <p className="mt-2 text-xs text-[#525252]">
              Facilities: {ambulance.facilities?.join(', ') || 'None'}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => editAmbulance(ambulance)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-bold"
              >
                Edit
              </button>

              <button
                type="button"
                onClick={() => toggleAmbulanceActivation(ambulance)}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  ambulance.isActive
                    ? 'border border-red-200 text-red-700'
                    : 'bg-green-600 text-white'
                }`}
              >
                {ambulance.isActive ? 'Deactivate' : 'Activate'}
              </button>
              <button
  type="button"
  onClick={() => void changeAmbulance(
    ambulance,
    'status',
    ambulance.operationalStatus === 'READY' ? 'MAINTENANCE' : 'READY'
  )}
  className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-bold"
>
  {ambulance.operationalStatus === 'READY' ? 'Maintenance' : 'Ready'}
</button>

<button
  type="button"
  disabled={
    !ambulance.isActive ||
    ambulance.operationalStatus !== 'READY' ||
    ambulance.availabilityStatus === 'RESERVED'
  }
  onClick={() => void changeAmbulance(
    ambulance,
    'availability',
    ambulance.availabilityStatus === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE'
  )}
  className="rounded-lg bg-[#171717] px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
>
  {ambulance.availabilityStatus === 'AVAILABLE' ? 'Take offline' : 'Make available'}
</button>
              <button
  type="button"
  onClick={() => permanentlyDeleteAmbulance(ambulance)}
  className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700"
>
  Delete permanently
</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  </section>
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
                  {booking.dispatch?.attempt > 0 && ` Â· Attempt #${booking.dispatch.attempt}`}
                  {booking.dispatch?.rejectedCount > 0 && ` Â· ${booking.dispatch.rejectedCount} rejected`}
                  {booking.dispatch?.timedOutCount > 0 && ` Â· ${booking.dispatch.timedOutCount} timed out`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </DashboardShell>
  );
};

export default AdminDashboardPage;
