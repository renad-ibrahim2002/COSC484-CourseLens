import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, Button, Field, Input, Modal } from '../../components/ui';
import CodeField from '../../components/CodeField';
import { DevCode } from '../auth/VerifyCode';
import { post } from '../../api/client';
import { formatSeconds, useCountdown } from '../../lib/useCountdown';

/**
 * Two steps: send a code to the new address (needs the current password), then enter it.
 * The new address replaces the old one only after the code is confirmed.
 */
export default function ChangeEmailModal({ open, onClose, onChanged }) {
  const [pending, setPending] = useState(null); // { email, devCode }
  const [notice, setNotice] = useState('');
  const [secondsLeft, startCountdown] = useCountdown(0);
  const start = useForm({ defaultValues: { newEmail: '', password: '' } });
  const confirm = useForm({ defaultValues: { code: '' } });

  const close = () => {
    setPending(null);
    setNotice('');
    start.reset();
    confirm.reset();
    onClose();
  };

  const sendCode = async (values) => {
    try {
      const r = await post('/me/email', values);
      setPending({ email: r.pendingEmail, devCode: r.devCode });
      startCountdown(r.resendAfter || 60);
    } catch (e) {
      const f = e.fieldErrors();
      if (Object.keys(f).length) Object.entries(f).forEach(([k, m]) => start.setError(k, { message: m }));
      else start.setError('newEmail', { message: e.message });
    }
  };

  const resend = async () => {
    setNotice('');
    try {
      const r = await post('/me/email/resend');
      setPending({ email: r.pendingEmail, devCode: r.devCode });
      startCountdown(r.resendAfter || 60);
      setNotice('We sent a new code.');
    } catch (e) {
      setNotice(e.message);
    }
  };

  const verify = async ({ code }) => {
    try {
      const r = await post('/me/email/verify', { code });
      onChanged(r.user);
      close();
    } catch (e) {
      confirm.setError('code', { message: e.message });
    }
  };

  return (
    <Modal open={open} onClose={close} title="Change your email">
      {!pending ? (
        <form onSubmit={start.handleSubmit(sendCode)} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Use another address from your university. We&apos;ll send it a 6-digit code; your email changes only after you enter it.
          </p>
          <Field label="New university email" id="ce-email" error={start.formState.errors.newEmail?.message}>
            <Input
              id="ce-email"
              type="email"
              autoComplete="email"
              error={start.formState.errors.newEmail}
              {...start.register('newEmail', { required: 'Enter the new email' })}
            />
          </Field>
          <Field label="Current password" id="ce-pw" error={start.formState.errors.password?.message}>
            <Input
              id="ce-pw"
              type="password"
              autoComplete="current-password"
              error={start.formState.errors.password}
              {...start.register('password', { required: 'Enter your password' })}
            />
          </Field>
          <div className="flex justify-end gap-2.5">
            <Button type="button" variant="ghost" size="md" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="md" loading={start.formState.isSubmitting}>
              Send code
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={confirm.handleSubmit(verify)} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Enter the code we sent to <span className="font-semibold text-ink">{pending.email}</span>. It expires in 15 minutes.
          </p>
          {notice && <Alert tone="brand">{notice}</Alert>}
          <DevCode code={pending.devCode} />
          <CodeField
            id="ce-code"
            autoFocus
            error={confirm.formState.errors.code?.message}
            {...confirm.register('code', {
              required: 'Enter the 6-digit code',
              pattern: { value: /^\d{6}$/, message: 'Enter the 6-digit code' },
            })}
          />
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <Button type="button" variant="outline" size="md" onClick={resend} disabled={secondsLeft > 0}>
              {secondsLeft > 0 ? `Resend code in ${formatSeconds(secondsLeft)}` : 'Resend code'}
            </Button>
            <div className="flex gap-2.5">
              <Button type="button" variant="ghost" size="md" onClick={() => setPending(null)}>
                Wrong email? Go back
              </Button>
              <Button type="submit" size="md" loading={confirm.formState.isSubmitting}>
                Confirm
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
