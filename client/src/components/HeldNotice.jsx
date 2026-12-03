import { Clock } from 'lucide-react';
import { Alert } from './ui';

/**
 * Explains to the author why their post is not public yet: what the automatic check found
 * and what happens next. Used in My reviews and My uploads.
 */
export default function HeldNotice({ status, flagReason, autoFlags = [], kind = 'review', editTo }) {
  if (status === 'published') return null;
  if (status === 'hidden') {
    return <Alert tone="danger">{flagReason || `A moderator hid this ${kind}. It is not public.`}</Alert>;
  }
  return (
    <Alert tone="warn" icon={Clock}>
      <p className="font-semibold">Waiting for moderator approval. Only you can see this {kind} for now.</p>
      {autoFlags.length > 0 ? (
        <>
          <p className="mt-1 font-normal">Our automatic check found what may be:</p>
          <ul className="mt-1 list-disc pl-5 font-normal">
            {autoFlags.map((f) => (
              <li key={f.kind}>
                {f.label}: {f.matches.map((m) => `“${m}”`).join(', ')}
              </li>
            ))}
          </ul>
        </>
      ) : (
        flagReason && <p className="mt-1 font-normal">{flagReason}</p>
      )}
      <p className="mt-1 font-normal">
        A moderator will approve or remove it, usually within a day.
        {editTo && ' If that wording was a mistake, edit it out and it will be published straight away.'}
      </p>
    </Alert>
  );
}
