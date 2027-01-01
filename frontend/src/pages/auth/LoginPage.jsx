import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import authApi from '../../services/auth.js';
import pageAmbulance from '../../assets/login/page-ambulance.png';
import citySkyline from '../../assets/login/city-skyline.svg';
import brandLogo from '../../images/myambulance-logo.png';
import adminShield from '../../assets/login/admin-shield.svg';
import fastResponseIcon from '../../assets/login/fast-response.svg';
import trustedServiceIcon from '../../assets/login/trusted-service.svg';
import betterCareIcon from '../../assets/login/better-care.svg';
import userIcon from '../../assets/login/user.svg';
import driverIcon from '../../assets/login/driver.svg';
import emailMobileIcon from '../../assets/login/email-mobile.svg';
import passwordIcon from '../../assets/login/password.svg';
import showPasswordIcon from '../../assets/login/show-password.svg';
import continueArrowIcon from '../../assets/login/continue-arrow.svg';
import addAccountIcon from '../../assets/login/add-account.svg';
import './LoginPage.css';

const benefits = [
  { label: 'Fast Response', icon: fastResponseIcon },
  { label: 'Trusted Service', icon: trustedServiceIcon },
  { label: 'Better Care', icon: betterCareIcon },
];

const accountTypes = [
  { role: 'USER', label: 'User', icon: userIcon },
  { role: 'DRIVER', label: 'Driver', icon: driverIcon },
];

const LoginPage = ({ expectedRole = 'USER' }) => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const routeRole = location.pathname.endsWith('/admin') ? 'ADMIN'
    : location.pathname.endsWith('/driver') ? 'DRIVER'
    : expectedRole;

  const [role, setRole] = useState(routeRole);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => window.localStorage.getItem('myambulance_remember') === 'true');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationAvailable, setVerificationAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const isAdmin = role === 'ADMIN';

  const clearFeedback = () => { setError(''); setNotice(''); setVerificationAvailable(false); };

  // Keep the selected role in step with the URL (e.g. the Admin Login link).
  useEffect(() => { setRole(routeRole); clearFeedback(); }, [routeRole]);

  const chooseRole = (nextRole) => { setRole(nextRole); clearFeedback(); };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const value = identifier.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    const isPhone = /^(?=.*\d)[0-9+ ()-]{7,20}$/.test(value);
    if (!value) { setError('Enter your email or mobile number.'); return; }
    if (!isEmail && !isPhone) { setError('Enter a valid email address or mobile number.'); return; }
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true); clearFeedback();
    try {
      window.localStorage.setItem('myambulance_remember', String(rememberMe));
      const user = await login({ email: value, password, accountType: role });
      const returnHome = Boolean(location.state?.booking || location.state?.from === '/patient/book');
      const destination = user.role === 'PATIENT'
        ? '/'
        : (returnHome ? '/' : (location.state?.from || `/${user.role.toLowerCase()}`));
      navigate(destination, { replace: true, state: returnHome || user.role === 'PATIENT' ? { booking: location.state?.booking, loginNotice: 'You are signed in. Continue booking from the home page.' } : location.state?.booking });
    } catch (requestError) {
      const message = requestError.response?.data?.message || '';
      setError(
        message ||
        (!requestError.response
          ? 'Could not reach MyAmbulance. Check your connection and try again.'
          : requestError.response.status === 429
            ? 'Too many requests. Please wait a moment and try again.'
            : 'Sign in failed. Please try again.')
      );
      setVerificationAvailable(message.toLowerCase().includes('verify your email') && isEmail);
    } finally { setBusy(false); }
  };

  const resendVerification = async () => {
    setBusy(true); setNotice('');
    try {
      const response = await authApi.resendVerification({ email: identifier.trim() });
      setNotice(response.data?.message || 'If an unverified account exists, verification instructions will be sent.');
      setVerificationAvailable(false);
    } catch (requestError) {
      setNotice(requestError.response?.data?.message || 'We could not send verification instructions. Try again shortly.');
    } finally { setBusy(false); }
  };

  return (
    <main className="ma-login" style={{ '--skyline': `url("${citySkyline}")` }}>
      <header className="ma-topbar">
        <Link to="/" aria-label="MyAmbulance home">
          <img className="ma-logo" src={brandLogo} alt="MyAmbulance: Book. Reach. Care." />
        </Link>
        <Link className="ma-admin" to="/login/admin"><img src={adminShield} alt="" />Admin Login</Link>
      </header>

      <div className="ma-content">
        <section className="ma-hero" aria-labelledby="hero-heading">
          <h1 id="hero-heading">Emergency Help,<span>Just a Click Away</span></h1>
          <p>Book an ambulance, get quick assistance and save lives.</p>
          <ul className="ma-benefits">
            {benefits.map(({ label, icon }) => (
              <li key={label}><span><img src={icon} alt="" /></span>{label}</li>
            ))}
          </ul>
          <img className="ma-ambulance" src={pageAmbulance} alt="" />
        </section>

        <section className="ma-card" aria-labelledby="login-heading">
          <h2 id="login-heading">Welcome <span>Back!</span></h2>
          <p className="ma-sub">
            {isAdmin ? 'Administrator access' : `Login to your ${role === 'DRIVER' ? 'driver' : 'user'} account`}
          </p>

          {!isAdmin && (
            <div className="ma-tabs" role="group" aria-label="Choose account type">
              <span className={`ma-slider${role === 'DRIVER' ? ' right' : ''}`} aria-hidden="true" />
              {accountTypes.map((type) => (
                <button key={type.role} type="button" aria-pressed={role === type.role} onClick={() => chooseRole(type.role)}>
                  <img src={type.icon} alt="" />{type.label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} noValidate>
            <label className="ma-field">
              <img src={emailMobileIcon} alt="" />
              <input autoComplete="username" type="text" value={identifier} placeholder="Email or Mobile Number" aria-label="Email or Mobile Number" aria-invalid={Boolean(error)}
                onChange={(event) => { setIdentifier(event.target.value); clearFeedback(); }} />
            </label>
            <div className="ma-field">
              <img src={passwordIcon} alt="" />
              <input autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={password} placeholder="Password" aria-label="Password" aria-invalid={Boolean(error && !password)}
                onChange={(event) => { setPassword(event.target.value); setError(''); }} />
              <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                {showPassword ? <Eye size={21} strokeWidth={1.8} /> : <img src={showPasswordIcon} alt="" />}
              </button>
            </div>

            <div className="ma-options">
              <label className="ma-remember">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span aria-hidden="true"><Check size={13} /></span>Remember Me
              </label>
              <Link to="/forgot-password">Forgot Password?</Link>
            </div>

            {(error || notice) && (
              <div className={`ma-feedback${notice ? ' success' : ''}`} role={notice ? 'status' : 'alert'}>
                {notice || error}
                {!notice && verificationAvailable && (
                  <button type="button" disabled={busy} onClick={resendVerification}>Resend Verification Email</button>
                )}
              </div>
            )}

            <button className="ma-submit" type="submit" disabled={busy}>
              {busy ? 'Logging in...' : <>Login<img src={continueArrowIcon} alt="" /></>}
            </button>
          </form>

          <p className="ma-separator">Don't have an account?</p>
          <Link className="ma-register" to={role === 'DRIVER' ? '/register/driver' : '/register'}><img src={addAccountIcon} alt="" />{role === 'DRIVER' ? 'Register as Driver' : 'Register Now'}</Link>
        </section>
      </div>
    </main>
  );
};

export default LoginPage;
