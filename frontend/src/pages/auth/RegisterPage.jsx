import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import brandLogo from '../../images/myambulance-logo.png';
import { Eye, EyeOff, MailCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import authApi from '../../services/auth.js';

const RegisterPage = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ role: 'PATIENT', name: '', email: '', phone: '', password: '', confirmPassword: '', hospitalName: '', address: '', city: '', state: '', postalCode: '', contactPhone: '', publicEmail: '', latitude: '18.5204', longitude: '73.8567' });
  const [showPassword, setShowPassword] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [pendingApproval, setPendingApproval] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const { confirmPassword, role, ...payload } = form;
      const userPayload = {
        name: payload.name,
        email: payload.email,
        phone: payload.phone,
        password: payload.password
      };
      const result = role === 'DRIVER'
        ? (await authApi.registerDriver(payload)).data.data
        : role === 'HOSPITAL'
          ? (await authApi.registerHospital(payload)).data.data
          : await register(userPayload);
      if (!result?.verificationRequired && !result?.pendingApproval) {
        navigate('/login/user', { replace: true, state: { notice: 'Account created. You can sign in now.' } });
        return;
      }
      setPendingApproval(Boolean(result?.pendingApproval));
      setSubmittedEmail(form.email.trim());
    } catch (requestError) {
      const status = requestError.response?.status;
      if (status === 409) {
        setSubmittedEmail(form.email.trim());
        setMessage('If this email needs verification, you can request a new message below.');
      } else {
        setError(requestError.response?.data?.message || 'Unable to create your account. Check your details and try again.');
      }
    } finally { setBusy(false); }
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await authApi.resendVerification({ email: submittedEmail });
      setMessage(response.data?.message || 'If an unverified account exists, new instructions will be sent.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not send another email. Please try again shortly.');
    } finally { setBusy(false); }
  };

  if (submittedEmail) return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200 sm:p-10" aria-labelledby="verification-title">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600"><MailCheck size={29} aria-hidden="true" /></span>
      <h1 id="verification-title" className="mt-5 text-3xl font-bold text-slate-900">{pendingApproval ? 'Registration submitted' : 'Check your email'}</h1>
      <p className="mt-3 text-slate-600">{pendingApproval ? 'An Admin must approve this Driver or Hospital account before it can sign in.' : 'If this email needs verification, use the button below to request a fresh link. Verify your address before signing in.'}</p>
      {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-left text-sm text-red-700" role="alert">{error}</p>}
      {message && <p className="mt-5 rounded-lg bg-emerald-50 p-3 text-left text-sm text-emerald-700" role="status">{message}</p>}
      {!pendingApproval && <button type="button" onClick={resend} disabled={busy} className="mt-6 w-full rounded-lg border border-red-600 px-4 py-3 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">
        {busy ? 'Sending…' : 'Resend verification email'}
      </button>}
      <Link className="mt-4 inline-block font-semibold text-red-700 hover:underline" to="/login/user">Return to login</Link>
    </section>
  </main>;

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <section className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200 sm:p-10" aria-labelledby="register-title">
      <Link to="/" aria-label="MyAmbulance home"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." className="h-12 w-auto object-contain" /></Link>
      <h1 id="register-title" className="mt-4 text-3xl font-bold text-slate-900">Create your account</h1>
      <p className="mt-2 text-slate-600">Sign up for ambulance coordination services.</p>
      <form onSubmit={submit} className="mt-8 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">Account type
          <select value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3">
            <option value="PATIENT">User</option>
            <option value="DRIVER">Driver</option>
            <option value="HOSPITAL">Hospital</option>
          </select>
        </label>
        <Field label="Full name" autoComplete="name" value={form.name} onChange={change('name')} />
        <Field label="Phone" type="tel" autoComplete="tel" value={form.phone} onChange={change('phone')} required={false} pattern="[0-9+ ()-]{7,20}" />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={change('email')} />
        <div className="hidden sm:block" aria-hidden="true" />
        <Field label="Password" autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={change('password')} minLength="8" toggle={() => setShowPassword((visible) => !visible)} showing={showPassword} />
        <Field label="Confirm password" autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={form.confirmPassword} onChange={change('confirmPassword')} minLength="8" />
        {form.role === 'HOSPITAL' && <>
          <Field label="Hospital name" value={form.hospitalName} onChange={change('hospitalName')} />
          <Field label="Hospital contact phone" type="tel" value={form.contactPhone} onChange={change('contactPhone')} />
          <Field label="Address" value={form.address} onChange={change('address')} />
          <Field label="City" value={form.city} onChange={change('city')} />
          <Field label="State" value={form.state} onChange={change('state')} />
          <Field label="Postal code" value={form.postalCode} onChange={change('postalCode')} />
          <Field label="Latitude" type="number" value={form.latitude} onChange={change('latitude')} />
          <Field label="Longitude" type="number" value={form.longitude} onChange={change('longitude')} />
        </>}
        <div className="sm:col-span-2">
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
          <button disabled={busy} className="mt-4 w-full rounded-lg bg-red-700 px-4 py-3 font-semibold text-white hover:bg-red-800 disabled:opacity-60">
            {busy ? 'Creating account…' : 'Create account'}
          </button>
          <p className="mt-4 text-center text-sm text-slate-600">Already registered? <Link className="font-semibold text-red-700 hover:underline" to="/login/user">Sign in</Link></p>
        </div>
      </form>
    </section>
  </main>;
};

const Field = ({ label, type = 'text', value, onChange, required = true, pattern, minLength, toggle, showing, autoComplete }) => (
  <label className="text-sm font-medium text-slate-700">{label}
    <span className="relative mt-1 block">
      <input autoComplete={autoComplete} required={required} pattern={pattern} minLength={minLength} type={type} value={value} onChange={onChange} className="w-full rounded-lg border border-slate-300 px-3 py-3 pr-11 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100" />
      {toggle && <button type="button" onClick={toggle} className="absolute right-3 top-3 text-slate-500" aria-label={showing ? 'Hide password' : 'Show password'}>{showing ? <EyeOff size={19} /> : <Eye size={19} />}</button>}
    </span>
  </label>
);

export default RegisterPage;
