import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import authApi from '../../services/auth.js';

const ResetPasswordPage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    if (!token) { setError('This password reset link is missing its token. Request a new one.'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await authApi.resetPassword({ token, password });
      setMessage('Password updated. Sign in with your new password.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'This reset link is invalid or expired. Request a new one.');
    } finally { setBusy(false); }
  };

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200 sm:p-10" aria-labelledby="reset-title">
      <Link to="/" aria-label="MyAmbulance home"><img src={brandLogo} alt="MyAmbulance — Book. Reach. Care." className="h-12 w-auto object-contain" /></Link>
      <h1 id="reset-title" className="mt-4 text-3xl font-bold text-slate-900">Choose a new password</h1>
      <p className="mt-2 text-slate-600">Use at least 8 characters.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block text-sm font-medium text-slate-700">New password
          <span className="relative mt-1 block">
            <input required minLength="8" maxLength="128" autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-3 pr-11 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100" />
            <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute right-3 top-3 text-slate-500" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-700">Confirm new password
          <input required minLength="8" maxLength="128" autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100" />
        </label>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
        {message && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{message}</p>}
        <button disabled={busy || Boolean(message)} className="w-full rounded-lg bg-red-700 px-4 py-3 font-semibold text-white hover:bg-red-800 disabled:opacity-60">{busy ? 'Updating…' : 'Update password'}</button>
        {message ? <Link className="block text-center text-sm font-semibold text-red-700 hover:underline" to="/login/user">Go to login</Link> : <Link className="block text-center text-sm font-semibold text-red-700 hover:underline" to="/forgot-password">Request another reset link</Link>}
      </form>
    </section>
  </main>;
};

export default ResetPasswordPage;
