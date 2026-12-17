import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleCheck, CircleX, MailCheck } from 'lucide-react';
import authApi from '../../services/auth.js';

const VerifyEmailPage = () => {
  const [params] = useSearchParams();
  const started = useRef(false);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const token = params.get('token') || '';

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      setStatus('failure');
      setError('This verification link is invalid. Request a new email and try again.');
      return;
    }

    window.history.replaceState(window.history.state, '', window.location.pathname);
    authApi.verifyEmail({ token }).then(() => {
      setStatus('success');
    }).catch((requestError) => {
      setError(requestError.response?.data?.message || 'This verification link is invalid or has expired. Request a new email and try again.');
      setStatus('failure');
    });
  }, [token]);

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200 sm:p-10" aria-live="polite">
      {status === 'loading' && <>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600"><MailCheck size={29} aria-hidden="true" /></span>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Verifying your email</h1>
        <p className="mt-3 text-slate-600">Please wait while we confirm your address.</p>
      </>}
      {status === 'success' && <>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-700"><CircleCheck size={30} aria-hidden="true" /></span>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Email verified</h1>
        <p className="mt-3 text-slate-600">Your account is ready. Sign in to continue.</p>
        <Link className="mt-6 inline-flex w-full justify-center rounded-lg bg-red-700 px-4 py-3 font-semibold text-white hover:bg-red-800" to="/login/user">Go to login</Link>
      </>}
      {status === 'failure' && <>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-700"><CircleX size={30} aria-hidden="true" /></span>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Could not verify email</h1>
        <p className="mt-3 text-red-700" role="alert">{error}</p>
        <Link className="mt-6 inline-flex w-full justify-center rounded-lg border border-red-600 px-4 py-3 font-semibold text-red-700 hover:bg-red-50" to="/login/user">Return to login</Link>
      </>}
    </section>
  </main>;
};

export default VerifyEmailPage;
