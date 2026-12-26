import { Ambulance, ClipboardList, LogOut, MapPinned, UserRound } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import getRoleLabel from '../../utils/roleLabels.js';
import brandLogo from '../../images/myambulance-logo.png';

const linksByRole = {
  PATIENT: [{ to: '/patient', label: 'Overview', icon: MapPinned }, { to: '/patient/book', label: 'Book ambulance', icon: Ambulance }, { to: '/patient/bookings', label: 'My bookings', icon: ClipboardList }],
  DRIVER: [{ to: '/driver', label: 'Dispatch', icon: Ambulance }],
  HOSPITAL: [{ to: '/hospital', label: 'Operations', icon: ClipboardList }],
  ADMIN: [{ to: '/admin', label: 'Operations', icon: ClipboardList }]
};

const DashboardShell = ({ children, title, eyebrow }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const links = linksByRole[user?.role] || [];
  const signOut = async () => { await logout(); navigate('/login/user', { replace: true }); };
  return <div className="min-h-screen bg-[#fafafa] text-neutral-900">
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <NavLink to={user?.role === 'PATIENT' ? '/patient' : `/${user?.role?.toLowerCase()}`} className="flex items-center" aria-label="MyAmbulance home"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." className="h-11 w-auto max-w-[200px] object-contain sm:h-12" /></NavLink>
        <div className="flex items-center gap-3 text-sm"><span className="hidden text-neutral-500 sm:block">{user?.name} · {getRoleLabel(user?.role)}</span><button onClick={signOut} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 font-semibold hover:bg-neutral-50"><LogOut size={16} /> Log out</button></div>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_1fr]">
      <aside className="rounded-2xl border border-neutral-200 bg-white p-3 lg:h-fit">
        <div className="mb-3 rounded-xl bg-red-50 p-3"><p className="text-xs font-bold uppercase tracking-wide text-red-700">{eyebrow || 'Secure workspace'}</p><p className="mt-1 font-semibold">{title}</p></div>
        <nav className="grid gap-1">{links.map(({ to, label, icon: Icon }) => <NavLink key={to} end={to === `/${user?.role?.toLowerCase()}` || to === '/patient'} to={to} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-red-600 text-white' : 'text-neutral-600 hover:bg-red-50 hover:text-red-700'}`}><Icon size={16} />{label}</NavLink>)}<NavLink to={`/${user?.role?.toLowerCase()}/profile`} className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-red-600 text-white' : 'text-neutral-600 hover:bg-red-50 hover:text-red-700'}`}><UserRound size={16} />Profile</NavLink></nav>
      </aside>
      <main><div className="mb-6"><p className="text-sm font-semibold uppercase tracking-wide text-red-600">{eyebrow || 'MyAmbulance'}</p><h1 className="mt-1 text-3xl font-bold tracking-tight">{title}</h1></div>{children}</main>
    </div>
  </div>;
};

export default DashboardShell;
