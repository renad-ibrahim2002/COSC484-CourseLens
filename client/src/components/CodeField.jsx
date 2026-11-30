import { forwardRef } from 'react';
import { Field, Input, cx } from './ui';

/**
 * One input for a 6-digit email code. A single field (rather than six boxes) works with
 * paste, password managers, iOS/Android one-time-code autofill and screen readers.
 */
const CodeField = forwardRef(function CodeField({ id = 'code', error, label = 'Verification code', className, onChange, ...props }, ref) {
  return (
    <Field label={label} id={id} error={error} hint="6 digits, from the email we sent you.">
      <Input
        ref={ref}
        id={id}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        placeholder="123456"
        error={error}
        className={cx('h-14 text-center font-mono text-2xl tracking-[0.5em]', className)}
        onChange={(e) => {
          e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
          onChange?.(e);
        }}
        {...props}
      />
    </Field>
  );
});

export default CodeField;
