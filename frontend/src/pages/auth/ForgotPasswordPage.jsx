import { useState } from 'react';
import { Link } from 'react-router-dom';
import brandLogo from '../../images/myambulance-logo.png';
import authApi from '../../services/auth.js';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await authApi.forgotPassword({ email: email.trim() });
      setMessage('If an account exists, password reset instructions will be sent.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not process your request. Please try again.');
    } finally { setBusy(false); }
  };

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200 sm:p-10" aria-labelledby="forgot-title">
      <Link to="/" aria-label="MyAmbulance home"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." className="h-12 w-auto object-contain" /></Link>
      <h1 id="forgot-title" className="mt-4 text-3xl font-bold text-slate-900">Reset your password</h1>
      <p className="mt-2 text-slate-600">Enter your account email and we’ll send reset instructions if it matches an account.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block text-sm font-medium text-slate-700" htmlFor="reset-email">Email address</label>
        <input id="reset-email" required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="-mt-3 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100" />
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
        {message && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-red-700 px-4 py-3 font-semibold text-white hover:bg-red-800 disabled:opacity-60">{busy ? 'Sending…' : 'Send reset instructions'}</button>
        <Link className="block text-center text-sm font-semibold text-red-700 hover:underline" to="/login/user">Back to sign in</Link>
      </form>
    </section>
  </main>;
};

export default ForgotPasswordPage;
