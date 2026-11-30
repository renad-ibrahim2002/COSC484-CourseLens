import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Mail } from 'lucide-react';
import AuthLayout, { AuthHeading } from './AuthLayout';
import { Alert, Button } from '../../components/ui';
import CodeField from '../../components/CodeField';
import { post } from '../../api/client';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/Toast';
import { formatSeconds, useCountdown } from '../../lib/useCountdown';

const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

/** Development only (MAIL_TRANSPORT=console): the API returns the code so the flow can be tried without email. */
export function DevCode({ code }) {
  if (!code) return null;
  return (
    <p className="rounded-lg border border-dashed border-field bg-white px-3 py-2 text-xs text-muted">
      Development mode (emails are printed in the API terminal). Your code is{' '}
      <strong className="font-mono text-ink" data-testid="dev-code">
        {code}
      </strong>
    </p>
  );
}

/**
 * "Enter the code we sent to <email>". Reached after registering (a code was just sent) or by a
 * signed-in user who has not verified yet (they can send a code from here).
 */
export default function VerifyCode() {
  const { state } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, setUser, logout, loading } = useAuth();
  const email = state?.email || user?.email;
  const next = safeNext(state?.next || params.get('next'));
  const justSent = !!state?.codeSent;

  const [devCode, setDevCode] = useState(state?.devCode);
  const [sent, setSent] = useState(justSent);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [secondsLeft, startCountdown] = useCountdown(justSent ? state?.resendAfter || 60 : 0);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { code: '' } });

  if (loading) return null;
  if (!email) return <Navigate to="/login" replace />;
  if (user?.isVerified) return <Navigate to={next} replace />;

  const onSubmit = async ({ code }) => {
    setNotice('');
    try {
      const d = await post('/auth/verify-email', { email, code });
      setUser(d.user);
      toast('Email verified. Welcome to CourseLens!');
      navigate(next, { replace: true });
    } catch (e) {
      setError('code', { message: e.message });
      setFocus('code');
    }
  };

  const sendCode = async () => {
    setSending(true);
    setNotice('');
    try {
      const r = await post('/auth/resend-verification', { email });
      if (r.devCode) setDevCode(r.devCode);
      setSent(true);
      startCountdown(r.resendAfter || 60);
      setNotice(`We sent a new code to ${email}. It may take a minute to arrive.`);
    } catch (e) {
      setNotice(e.message);
    } finally {
      setSending(false);
    }
  };

  // "Wrong email? Go back": back to the sign-up form (signed-in unverified users are logged out first).
  const goBack = async () => {
    if (user) await logout();
    navigate('/register', { state: { values: state?.values } });
  };

  return (
    <AuthLayout>
      <div className="flex flex-col gap-5">
        <span className="inline-flex size-11 items-center justify-center rounded-[14px] bg-brand-soft text-brand-ink">
          <Mail className="size-5" aria-hidden />
        </span>
        <AuthHeading
          title="Check your email"
          sub={
            sent ? (
              <>
                Enter the code we sent to <span className="font-semibold text-ink">{email}</span>. It expires in 15 minutes.
              </>
            ) : (
              <>
                Verify <span className="font-semibold text-ink">{email}</span> to post reviews, ratings and resources. We&apos;ll email you
                a 6-digit code.
              </>
            )
          }
        />
        {notice && <Alert tone="brand">{notice}</Alert>}
        <DevCode code={devCode} />

        {sent ? (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
            <CodeField
              id="code"
              autoFocus
              error={errors.code?.message}
              {...register('code', {
                required: 'Enter the 6-digit code',
                pattern: { value: /^\d{6}$/, message: 'Enter the 6-digit code' },
              })}
            />
            <Button type="submit" size="lg" className="h-12" loading={isSubmitting}>
              Verify email
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <Button type="button" variant="outline" size="md" onClick={sendCode} loading={sending} disabled={secondsLeft > 0}>
                {secondsLeft > 0 ? `Resend code in ${formatSeconds(secondsLeft)}` : 'Resend code'}
              </Button>
              <button type="button" onClick={goBack} className="font-semibold text-brand hover:underline">
                Wrong email? Go back
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <Button size="lg" className="h-12" onClick={sendCode} loading={sending}>
              Send code
            </Button>
            <button type="button" onClick={goBack} className="self-start text-sm font-semibold text-brand hover:underline">
              Wrong email? Go back
            </button>
          </div>
        )}

        {user ? (
          <p className="text-center text-sm text-muted">
            <Link to={next} className="font-semibold text-brand hover:underline">
              Do this later
            </Link>{' '}
            (you can browse, but not post, until you verify)
          </p>
        ) : (
          <p className="text-center text-sm text-muted">
            Already verified?{' '}
            <Link to="/login" className="font-semibold text-brand hover:underline">
              Log in
            </Link>
          </p>
        )}
      </div>
    </AuthLayout>
  );
}
