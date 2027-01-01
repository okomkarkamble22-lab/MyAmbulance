import { useEffect, useState } from 'react';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { listHospitals, updateHospital } from '../../services/hospital.js';
import {
  listAmbulances,
  createAmbulance,
  updateAmbulance,
  updateAmbulanceAvailability,
  updateAmbulanceStatus,
  activateAmbulance,
  deactivateAmbulance
} from '../../services/ambulance.js';
import { listAssignableDrivers } from '../../services/driver.js';
import { listBookings } from '../../services/booking.js';
import { useSocket } from '../../context/SocketContext.jsx';

const HospitalDashboardPage = () => {
  const { socket } = useSocket();
  const [hospital, setHospital] = useState(null);
  const [ambulances, setAmbulances] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [state, setState] = useState('loading');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

    const [fleetSearch, setFleetSearch] = useState('');
  const [fleetCategory, setFleetCategory] = useState('');
  const [fleetLoading, setFleetLoading] = useState(false);
  const [fleetSaving, setFleetSaving] = useState(false);
  const [editingAmbulance, setEditingAmbulance] = useState(null);
  const [showAmbulanceForm, setShowAmbulanceForm] = useState(false);

  const emptyAmbulanceForm = {
    registrationNumber: '',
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
  const loadBookings = async () => {
    const bookingList = await listBookings({ limit: 100 });
    setBookings(bookingList.data.data.items || []);
  };
     const loadFleet = async (filters = {}) => {
    try {
      setFleetLoading(true);
      setError('');

      const { data } = await listAmbulances({
        limit: 100,
        ...filters
      });

      setAmbulances(data.data.items || []);
    } catch (requestError) {
      setError(
        requestError.userMessage ||
        requestError.response?.data?.message ||
        'Could not load hospital ambulances.'
      );
    } finally {
      setFleetLoading(false);
    }
  };
  const load = async () => {
    try {
      const [hospitals, fleet, bookingList, assignableDrivers] = await Promise.all([
        listHospitals({ limit: 10 }),
        listAmbulances({ limit: 100 }),
        listBookings({ limit: 100 }),
        listAssignableDrivers()
      ]);
      setHospital(hospitals.data.data.items?.[0] || null);
      setAmbulances(fleet.data.data.items || []);
      setBookings(bookingList.data.data.items || []);
      setDrivers(assignableDrivers.data.data.items || []);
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
    const saveAmbulance = async (event) => {
    event.preventDefault();

    if (!hospital) return;

    try {
      setFleetSaving(true);
      setError('');
      setMessage('');

      const payload = {
        registrationNumber: ambulanceForm.registrationNumber.trim(),
        category: ambulanceForm.category,
        facilities: ambulanceForm.facilities,
        ...(ambulanceForm.assignedDriver && {
  assignedDriver: ambulanceForm.assignedDriver
}),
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
        await updateAmbulance(editingAmbulance.id, payload);
        setMessage('Ambulance updated successfully.');
      } else {
        await createAmbulance({
          ...payload,
          hospitalId: hospital.id
        });
        setMessage('Ambulance registered successfully.');
      }

      setAmbulanceForm(emptyAmbulanceForm);
      setEditingAmbulance(null);
      setShowAmbulanceForm(false);

      await loadFleet();
    } catch (requestError) {
      setError(
        requestError.userMessage ||
        requestError.response?.data?.message ||
        'Ambulance could not be saved.'
      );
    } finally {
      setFleetSaving(false);
    }
  };
    const editAmbulance = (ambulance) => {
    setEditingAmbulance(ambulance);
    setAmbulanceForm({
      registrationNumber: ambulance.registrationNumber || '',
      category: ambulance.category || 'BASIC',
      assignedDriver: ambulance.assignedDriverId || '',
      vehicleModel: ambulance.vehicleModel || '',
      manufacturer: ambulance.manufacturer || '',
      manufacturingYear: ambulance.manufacturingYear || '',
      seatingCapacity: ambulance.seatingCapacity || '',
      facilities: ambulance.facilities || [],
      description: ambulance.description || ''
    });
    setShowAmbulanceForm(true);
    setMessage('');
    setError('');
  };

  const changeAmbulanceStatus = async (ambulance, operationalStatus) => {
    try {
      setError('');
      setMessage('');

      await updateAmbulanceStatus(ambulance.id, operationalStatus);

      setMessage('Ambulance operational status updated.');
      await loadFleet();
    } catch (requestError) {
      setError(
        requestError.userMessage ||
        requestError.response?.data?.message ||
        'Could not update operational status.'
      );
    }
  };
   const changeAmbulanceAvailability = async (
    ambulance,
    availabilityStatus
  ) => {
    try {
      setError('');
      setMessage('');

      await updateAmbulanceAvailability(
        ambulance.id,
        availabilityStatus
      );

      setMessage('Ambulance availability updated.');
      await loadFleet();
    } catch (requestError) {
      setError(
        requestError.userMessage ||
        requestError.response?.data?.message ||
        'Could not update ambulance availability.'
      );
    }
  };
  const toggleAmbulanceActivation = async (ambulance) => {
    try {
      setError('');
      setMessage('');

      if (ambulance.isActive) {
        await deactivateAmbulance(ambulance.id);
        setMessage('Ambulance deactivated.');
      } else {
        await activateAmbulance(ambulance.id);
        setMessage('Ambulance activated.');
      }

      await loadFleet();
    } catch (requestError) {
      setError(
        requestError.userMessage ||
        requestError.response?.data?.message ||
        'Could not update ambulance activation.'
      );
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[#171717]">Fleet management</h2>
                  <p className="mt-1 text-sm text-neutral-500">
                    Register and manage your hospital ambulances.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingAmbulance(null);
                    setAmbulanceForm(emptyAmbulanceForm);
                    setShowAmbulanceForm(true);
                    setError('');
                    setMessage('');
                  }}
                  className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-bold text-white"
                >
                  + Register ambulance
                </button>
              </div>

              {showAmbulanceForm && (
                <form onSubmit={saveAmbulance} className="mt-5 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                  <h3 className="font-bold text-[#171717]">
                    {editingAmbulance ? 'Edit ambulance' : 'Register new ambulance'}
                  </h3>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-semibold">
                      Registration number *
                      <input
                        required
                        maxLength={32}
                        value={ambulanceForm.registrationNumber}
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          registrationNumber: event.target.value
                        })}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Ambulance category *
                      <select
                        required
                        value={ambulanceForm.category}
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          category: event.target.value
                        })}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      >
                        {['BASIC', 'BLS', 'ALS', 'ICU'].map((value) => (
                          <option key={value} value={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-semibold">
  Assigned driver
  <select
    value={ambulanceForm.assignedDriver}
    onChange={(event) => setAmbulanceForm({
      ...ambulanceForm,
      assignedDriver: event.target.value
    })}
    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
  >
    <option value="">No driver assigned</option>
    {drivers.map((driver) => (
      <option key={driver.id} value={driver.id}>
        {driver.displayName}
      </option>
    ))}
  </select>
</label>

                    <label className="text-sm font-semibold">
                      Vehicle model
                      <input
                        maxLength={100}
                        value={ambulanceForm.vehicleModel}
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          vehicleModel: event.target.value
                        })}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Manufacturer
                      <input
                        maxLength={100}
                        value={ambulanceForm.manufacturer}
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          manufacturer: event.target.value
                        })}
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
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          manufacturingYear: event.target.value
                        })}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Seating capacity
                      <input
                        type="number"
                        min="1"
                        value={ambulanceForm.seatingCapacity}
                        onChange={(event) => setAmbulanceForm({
                          ...ambulanceForm,
                          seatingCapacity: event.target.value
                        })}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      />
                    </label>
                  </div>

                  <label className="mt-3 block text-sm font-semibold">
                    Description
                    <textarea
                      maxLength={1000}
                      value={ambulanceForm.description}
                      onChange={(event) => setAmbulanceForm({
                        ...ambulanceForm,
                        description: event.target.value
                      })}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2"
                      rows={2}
                    />
                  </label>

                  <div className="mt-4">
                    <p className="text-sm font-bold">Facilities</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {[
                        'OXYGEN',
                        'VENTILATOR',
                        'CARDIAC_MONITOR',
                        'DEFIBRILLATOR',
                        'FIRST_AID',
                        'STRETCHER',
                        'WHEELCHAIR'
                      ].map((facility) => (
                        <label key={facility} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={ambulanceForm.facilities.includes(facility)}
                            onChange={(event) => {
                              const facilities = event.target.checked
                                ? [...ambulanceForm.facilities, facility]
                                : ambulanceForm.facilities.filter((item) => item !== facility);

                              setAmbulanceForm({
                                ...ambulanceForm,
                                facilities
                              });
                            }}
                          />
                          {facility.replaceAll('_', ' ')}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={fleetSaving}
                      className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {fleetSaving
                        ? 'Saving...'
                        : editingAmbulance
                          ? 'Save changes'
                          : 'Register ambulance'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAmbulanceForm(false);
                        setEditingAmbulance(null);
                        setAmbulanceForm(emptyAmbulanceForm);
                      }}
                      className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-bold"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  loadFleet({
                    registrationNumber: fleetSearch || undefined,
                    category: fleetCategory || undefined
                  });
                }}
                className="mt-5 grid gap-3 sm:grid-cols-3"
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

                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-bold text-white"
                >
                  Search fleet
                </button>
              </form>

              <div className="mt-5">
                <h3 className="font-bold text-[#171717]">Registered ambulances</h3>

                {fleetLoading && <p className="mt-3 text-sm text-neutral-500">Loading fleet...</p>}

                {!fleetLoading && ambulances.length === 0 && (
                  <p className="mt-3 rounded-lg bg-neutral-50 p-4 text-sm text-neutral-500">
                    No ambulances registered yet.
                  </p>
                )}

                <div className="mt-3 grid gap-3">
                  {ambulances.map((ambulance) => {
                    const transitions = {
                      READY: ['MAINTENANCE', 'OUT_OF_SERVICE'],
                      MAINTENANCE: ['READY', 'OUT_OF_SERVICE'],
                      OUT_OF_SERVICE: ['READY', 'MAINTENANCE']
                    };

                    return (
                      <div key={ambulance.id} className="rounded-xl border border-neutral-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <b>{ambulance.registrationNumber}</b>
                          <StatusBadge status={ambulance.availabilityStatus} />
                        </div>

                        <p className="mt-1 text-sm text-neutral-600">
                          {ambulance.category} · {ambulance.vehicleModel || 'Model not specified'}
                        </p>

                        <p className="mt-1 text-xs text-neutral-500">
                          Operational: {ambulance.operationalStatus}
                        </p>
                                                <p className="mt-1 text-xs text-neutral-500">
                          Driver: {ambulance.assignedDriver?.displayName || 'No driver assigned'}
                          {ambulance.assignedDriver?.experienceYears != null &&
                            ` | ${ambulance.assignedDriver.experienceYears} years experience`}
                        </p>

                        <p className="mt-1 text-xs text-neutral-500">
                          Facilities: {ambulance.facilities?.join(', ') || 'None'}
                        </p>
                                             {ambulance.availabilityStatus === 'AVAILABLE' && (
                          <button
                            type="button"
                            onClick={() =>
                              changeAmbulanceAvailability(ambulance, 'UNAVAILABLE')
                            }
                            className="mt-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-bold"
                          >
                            Mark unavailable
                          </button>
                        )}

                        {ambulance.availabilityStatus === 'UNAVAILABLE' &&
                          ambulance.isActive &&
                          ambulance.operationalStatus === 'READY' && (
                            <button
                              type="button"
                              onClick={() =>
                                changeAmbulanceAvailability(ambulance, 'AVAILABLE')
                              }
                              className="mt-2 rounded-lg border border-green-300 px-3 py-2 text-xs font-bold text-green-700"
                            >
                              Mark available
                            </button>
                          )}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => editAmbulance(ambulance)}
                            className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-bold"
                          >
                            Edit
                          </button>

                          {transitions[ambulance.operationalStatus]?.map((nextStatus) => (
                            <button
                              key={nextStatus}
                              type="button"
                              onClick={() => changeAmbulanceStatus(ambulance, nextStatus)}
                              className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-bold"
                            >
                              Set {nextStatus.replaceAll('_', ' ')}
                            </button>
                          ))}

                          <button
                            type="button"
                            onClick={() => toggleAmbulanceActivation(ambulance)}
                            className={`rounded-lg px-3 py-2 text-xs font-bold text-white ${
                              ambulance.isActive ? 'bg-neutral-700' : 'bg-[#16A34A]'
                            }`}
                          >
                            {ambulance.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-7 border-t border-neutral-200 pt-5">
                <h3 className="font-bold text-[#171717]">Recent bookings</h3>

                <div className="mt-3 grid gap-3">
                  {bookings.slice(0, 8).map((booking) => (
                    <div key={booking.id} className="rounded-xl bg-[#FAFAFA] p-3 text-sm">
                      <b>{booking.bookingReference}</b>
                      <span className="ml-2">
                        <StatusBadge status={booking.status} />
                      </span>
                      <p className="mt-1 text-neutral-600">
                        {booking.pickup?.description}
                      </p>
                    </div>
                  ))}

                  {bookings.length === 0 && (
                    <p className="text-sm text-neutral-500">No bookings available.</p>
                  )}
                </div>
              </div>
            </section>

          </div>
        </>
      )}
    </DashboardShell>
  );
};

export default HospitalDashboardPage;
