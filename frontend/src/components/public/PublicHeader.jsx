import { CircleUserRound, LogOut, Menu, Phone, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import brandLogo from '../../images/myambulance-logo.png';
import './public-ui.css';
import '../common/common-ui.css';
import { useAuth } from '../../context/AuthContext.jsx';

export default function PublicHeader({ active = '' }) {
  const { user, isAuthenticated, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <header className="public-header">
    <div className="public-header-inner">
      <Link className="public-brand" to="/" onClick={close}><img src={brandLogo} alt="MyAmbulance" /></Link>
      <a className="public-call public-call-left" href="tel:108"><Phone size={15} />Call 108</a>
      <button className="public-menu" type="button" onClick={() => setOpen(value => !value)} aria-label={open ? 'Close navigation' : 'Open navigation'}>{open ? <X /> : <Menu />}</button>
      <nav className={`public-nav${open ? ' is-open' : ''}`}>
        <Link className={active === 'home' ? 'is-active' : ''} to="/" onClick={close}>Home</Link>
        <Link className={active === 'booking' ? 'is-active' : ''} to="/find-ambulance" onClick={close}>Find Ambulance</Link>
        <a href="/#hospitals" onClick={close}>Hospitals</a>
        <a href="/#how-it-works" onClick={close}>How It Works</a>
        <a href="/#about" onClick={close}>About Us</a>
        <a href="/#contact" onClick={close}>Contact</a>
        {isAuthenticated ? <>
          <span className="public-auth-status"><i/>Logged in</span>
          <Link className="public-profile-link" to={`/${user.role.toLowerCase()}`} onClick={close}><CircleUserRound size={17}/>{user.name || 'My dashboard'}</Link>
          <button className="public-logout" type="button" onClick={async () => { close(); await logout(); }}>Log out <LogOut size={15}/></button>
        </> : <>
          <Link to="/login/user" onClick={close}>Login</Link>
          <Link className="public-signup" to="/register" onClick={close}>Sign Up</Link>
        </>}
        <a className="public-call" href="tel:108"><Phone size={16} />Call 108</a>
      </nav>
    </div>
  </header>;
}
