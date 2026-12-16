import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, HeartPulse, ShieldCheck, Siren, UserRound, Truck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import authApi from '../../services/auth.js';
// Unsplash photo by Walter Dziemianczyk, used under the Unsplash License.
import ambulancePhoto from '../../assets/ambulance-login.webp';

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
  const isDriver = expectedRole === 'DRIVER';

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
    <header className="auth-topbar">
      <Link className="brand" to="/login/user" aria-label="MyAmbulance home"><span className="brand-mark"><HeartPulse size={24} strokeWidth={2.3} /></span><span className="brand-copy"><strong>My<span>Ambulance</span></strong><small>Swift Care. Safer Tomorrow.</small></span></Link>
      <Link className="admin-login" to="/login/user"><ShieldCheck size={17} /> Admin Login</Link>
    </header>
    <div className="auth-layout">
      <section className="auth-hero" aria-labelledby="hero-heading">
        <div className="hero-copy">
          <p className="hero-tagline"><span className="tagline-dot" /> Swift Care. Safer Tomorrow.</p>
          <h1 id="hero-heading">Emergency Help,<br /><span>Just a Click Away</span></h1>
          <p className="hero-description">Book an ambulance, get quick assistance and save lives.</p>
          <div className="service-highlights">
            <div><span><Siren size={19} /></span><b>Fast Response</b></div>
            <div><span><ShieldCheck size={19} /></span><b>Trusted Service</b></div>
            <div><span><HeartPulse size={19} /></span><b>Better Care</b></div>
          </div>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <svg className="heartbeat-line" viewBox="0 0 560 92" fill="none"><path d="M0 49h112l24-1 18-23 19 48 22-60 24 37h42l20-1 16-16 18 29 19-36 19 23h207" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/><path d="M282 20c-8-12-29-10-30 7-1 13 21 27 30 33 9-6 31-20 30-33-1-17-22-19-30-7Z" fill="#DC2626" stroke="#DC2626" strokeWidth="2"/></svg>
          <img className="ambulance-photo" src={ambulancePhoto} alt="White ambulance with red emergency markings" />
        </div>
        <div className="hero-bottom-shape" />
      </section>

      <section className="login-panel" aria-labelledby="login-heading">
        <div className="login-card">
          <div className="card-heading"><div className="mobile-brand-mark"><HeartPulse size={21}/></div><h2 id="login-heading">Welcome Back!</h2><p>Login to access your account</p></div>
          <div className="account-tabs" role="tablist" aria-label="Choose account type">
            <Link role="tab" aria-selected={!isDriver} to="/login/user" className={`account-tab ${!isDriver ? 'active' : ''}`}><UserRound size={18} /> User</Link>
            <Link role="tab" aria-selected={isDriver} to="/login/driver" className={`account-tab ${isDriver ? 'active' : ''}`}><Truck size={18} /> Driver</Link>
          </div>
          <form className="login-form" onSubmit={submit} noValidate>
            <label className="form-field"><span>Email or Mobile Number</span><input autoComplete="username" inputMode="email" type="text" value={identifier} onChange={(event) => {setIdentifier(event.target.value); setError(''); setVerificationAvailable(false);}} placeholder="Enter email or mobile number" aria-invalid={Boolean(error)} /></label>
            <label className="form-field"><span>Password</span><span className="password-wrap"><input autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => {setPassword(event.target.value); setError('');}} placeholder="Enter your password" aria-invalid={Boolean(error && !password)} /><button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>
            <div className="login-options"><label className="remember-option"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /><span className="custom-check"><Check size={13}/></span>Remember Me</label><Link to="/forgot-password">Forgot Password?</Link></div>
            {error && <div className="login-alert" role="alert">{error}{verificationAvailable && <button type="button" className="resend-link" disabled={busy} onClick={resendVerification}>Resend Verification Email</button>}</div>}
            {notice && <div className="login-notice" role="status">{notice}</div>}
            <button className="login-submit" type="submit" disabled={busy}>{busy ? <><span className="button-spinner"/> Logging in...</> : 'Login'}</button>
          </form>
          <div className="register-separator"><span>Don't have an account?</span></div>
          <Link className="register-button" to="/register">Register Now</Link>
        </div>
        <p className="login-secure-note"><ShieldCheck size={15}/> Your information is protected and secure</p>
      </section>
    </div>
    <footer className="auth-footer">Copyright {new Date().getFullYear()} MyAmbulance <span>|</span> Here when every second matters.</footer>
  </main>;
};

export default LoginPage;
