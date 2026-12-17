import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import authApi from '../../services/auth.js';
import pageAmbulance from '../../assets/login/page-ambulance.png';
import softArcsAndCross from '../../assets/login/soft-arcs-cross.svg';
import citySkyline from '../../assets/login/city-skyline.svg';
import foregroundWaves from '../../assets/login/foreground-waves.svg';
import heartbeatConnector from '../../assets/login/heartbeat-connector.svg';
import brandEmblem from '../../assets/login/brand-emblem.png';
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

const benefits = [
  { label: 'Fast Response', icon: fastResponseIcon },
  { label: 'Trusted Service', icon: trustedServiceIcon },
  { label: 'Better Care', icon: betterCareIcon },
];

const getCanvasScale = () => {
  if (typeof window === 'undefined' || window.innerWidth <= 1100) return 1;
  return Math.min(1, window.innerWidth / 1440, window.innerHeight / 810);
};

const LoginPage = ({ expectedRole = 'USER' }) => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => window.localStorage.getItem('myambulance_remember') === 'true');
  const [error, setError] = useState('');
  const [verificationAvailable, setVerificationAvailable] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [canvasScale, setCanvasScale] = useState(getCanvasScale);
  const isDriver = expectedRole === 'DRIVER';
  const isAdmin = expectedRole === 'ADMIN';
  const hasFeedback = Boolean(error || notice);

  useEffect(() => {
    const updateCanvasScale = () => setCanvasScale(getCanvasScale());
    window.addEventListener('resize', updateCanvasScale);
    return () => window.removeEventListener('resize', updateCanvasScale);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const value = identifier.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    const isPhone = /^(?=.*\d)[0-9+ ()-]{7,20}$/.test(value);
    if (!value) { setError('Enter your email or mobile number.'); return; }
    if (!isEmail && !isPhone) { setError('Enter a valid email address or mobile number.'); return; }
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true); setError(''); setNotice(''); setVerificationAvailable(false);
    try {
      window.localStorage.setItem('myambulance_remember', String(rememberMe));
      const user = await login({ email: value, password, accountType: expectedRole });
      navigate(location.state?.from || `/${user.role.toLowerCase()}`, { replace: true });
    } catch (requestError) {
      const message = requestError.response?.data?.message || '';
      setError(message || (requestError.request ? 'Could not reach MyAmbulance. Check your connection and try again.' : 'Sign in failed. Please try again.'));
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

  return <main className="auth-page">
    <div className="auth-canvas" style={{
      '--canvas-scale': canvasScale,
      '--canvas-width': `${1440 * canvasScale}px`,
      '--canvas-height': `${810 * canvasScale}px`,
    }}>
      <div className="auth-design">
      <div className="login-artwork" aria-hidden="true">
        <img className="artwork-full artwork-arcs" src={softArcsAndCross} alt="" />
        <div className="artwork-city"><img src={citySkyline} alt="" /></div>
        <img className="artwork-ambulance" src={pageAmbulance} alt="" />
        <img className="artwork-full artwork-heartbeat" src={heartbeatConnector} alt="" />
        <img className="artwork-full artwork-waves" src={foregroundWaves} alt="" />
      </div>

      <header className="auth-topbar">
        <Link className="brand" to="/login/user" aria-label="MyAmbulance home">
          <span className="brand-emblem"><img src={brandEmblem} alt="" /></span>
          <span className="brand-copy"><strong>My<span>Ambulance</span></strong><small>Swift Care. Safer Tomorrow.</small></span>
        </Link>
        <Link className="admin-login" to="/login/admin"><img src={adminShield} alt="" /><span>Admin Login</span></Link>
      </header>

      <section className="auth-hero" aria-labelledby="hero-heading">
        <h1 id="hero-heading">Emergency Help,<br /><span>Just a Click Away</span></h1>
        <p className="hero-description">Book an ambulance, get quick assistance<br />and save lives.</p>
        <div className="service-highlights">
          {benefits.map((benefit, index) => <div className="service-benefit" key={benefit.label}>
            <span className="benefit-icon"><img src={benefit.icon} alt="" /></span>
            <b>{benefit.label}</b>
            {index < benefits.length - 1 && <span className="benefit-divider" aria-hidden="true" />}
          </div>)}
        </div>
      </section>

      <section className={`login-card${hasFeedback ? ' has-feedback' : ''}`} aria-labelledby="login-heading">
        <div className="card-heading">
          <h2 id="login-heading">Welcome <span>Back!</span></h2>
          <p>{isAdmin ? 'Administrator access' : 'Login to access your account'}</p>
        </div>
        {!isAdmin && <div className="account-tabs" role="tablist" aria-label="Choose account type">
          <button type="button" role="tab" aria-selected={!isDriver} onClick={() => navigate('/login/user')} className={`account-tab${!isDriver ? ' active' : ''}`}>
            <img src={userIcon} alt="" /><span>User</span>
          </button>
          <button type="button" role="tab" aria-selected={isDriver} onClick={() => navigate('/login/driver')} className={`account-tab${isDriver ? ' active' : ''}`}>
            <img src={driverIcon} alt="" /><span>Driver</span>
          </button>
        </div>}
        {!isAdmin && <div className="tab-underline" aria-hidden="true"><span /></div>}

        <form className="login-form" onSubmit={submit} noValidate>
          <div className="credentials">
            <label className="form-field">
              <img src={emailMobileIcon} alt="" />
              <input autoComplete="username" inputMode="email" type="text" value={identifier} onChange={(event) => { setIdentifier(event.target.value); setError(''); setVerificationAvailable(false); }} placeholder="Email or Mobile Number" aria-label="Email or Mobile Number" aria-invalid={Boolean(error)} />
            </label>
            <div className="form-field password-field">
              <img src={passwordIcon} alt="" />
              <input autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} placeholder="Password" aria-label="Password" aria-invalid={Boolean(error && !password)} />
              <button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                {showPassword ? <Eye size={21} strokeWidth={1.8} /> : <img src={showPasswordIcon} alt="" />}
              </button>
            </div>
          </div>
          <div className="login-options">
            <label className="remember-option">
              <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
              <span className="custom-check"><Check size={13} /></span><span>Remember Me</span>
            </label>
            <Link to="/forgot-password">Forgot Password?</Link>
          </div>
          {(error || notice) && <div className={`login-feedback${notice ? ' success' : ''}`} role={notice ? 'status' : 'alert'}>
            {error || notice}
            {error && verificationAvailable && <button type="button" className="resend-link" disabled={busy} onClick={resendVerification}>Resend Verification Email</button>}
          </div>}
          <button className="login-submit" type="submit" disabled={busy}>
            <span>{busy ? 'Logging in...' : 'Login'}</span>
            {!busy && <img src={continueArrowIcon} alt="" />}
            {busy && <span className="button-spinner" aria-hidden="true" />}
          </button>
        </form>
        <div className="register-separator"><span>Don't have an account?</span></div>
        <Link className="register-button" to="/register"><img src={addAccountIcon} alt="" /><span>Register Now</span></Link>
      </section>
      </div>
    </div>
  </main>;
};

export default LoginPage;
