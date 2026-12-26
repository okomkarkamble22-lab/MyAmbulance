import { useEffect, useState } from 'react';
import { Ambulance, ArrowRight, ClipboardList, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/dashboard/DashboardShell.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Loader from '../../components/common/Loader.jsx';
import { listBookings } from '../../services/booking.js';
import { useAuth } from '../../context/AuthContext.jsx';

const PatientDashboardPage = () => {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [state, setState] = useState('loading');
  useEffect(() => { listBookings({ limit: 100 }).then(({ data }) => { setBookings(data.data.items || []); setState('ready'); }).catch(() => setState('error')); }, []);
  const active = bookings.filter((booking) => ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(booking.status));
  return <DashboardShell title="User dashboard" eyebrow="Emergency care, connected"><div className="grid gap-4 sm:grid-cols-3"><div className="rounded-2xl bg-red-600 p-5 text-white"><Ambulance /><p className="mt-4 text-3xl font-bold">{active.length}</p><p className="text-sm text-red-100">Active bookings</p></div><div className="rounded-2xl border border-neutral-200 bg-white p-5"><ClipboardList className="text-red-600" /><p className="mt-4 text-3xl font-bold">{bookings.length}</p><p className="text-sm text-neutral-500">Total bookings</p></div><div className="rounded-2xl border border-neutral-200 bg-white p-5"><UserRound className="text-red-600" /><p className="mt-4 truncate text-lg font-bold">{user?.name}</p><p className="text-sm text-neutral-500">Verified account</p></div></div><div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]"><section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Recent bookings</h2><p className="mt-1 text-sm text-neutral-500">Live records from your account.</p></div><Link to="/patient/bookings" className="text-sm font-bold text-red-700">View all</Link></div>{state === 'loading' && <Loader />}{state === 'error' && <p className="mt-5 text-sm text-red-700">Booking history could not be loaded.</p>}{state === 'ready' && !bookings.length && <p className="mt-5 rounded-xl bg-neutral-50 p-5 text-sm text-neutral-600">No bookings yet.</p>}{bookings.slice(0, 5).map((booking) => <Link key={booking.id} to={`/patient/bookings/${booking.id}`} className="mt-3 block rounded-xl border border-neutral-200 p-4 hover:border-red-300"><div className="flex items-center justify-between gap-3"><div><p className="font-bold">{booking.bookingReference}</p><p className="mt-1 text-xs text-neutral-500">{booking.pickup?.description}</p></div><StatusBadge status={booking.status} /></div></Link>)}</section><aside className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Need an ambulance?</h2><p className="mt-2 text-sm leading-6 text-neutral-600">Search current inventory, choose the care level you need and confirm a real booking.</p><Link to="/patient/book" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700">Book now <ArrowRight size={16} /></Link></aside></div></DashboardShell>;
};
export default PatientDashboardPage;
