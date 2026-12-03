import { Meter } from './ui';
import { EFFORT, QUALITY, effortLabel } from '../lib/ratings';

/**
 * The four scored criteria (their average is the overall score), then effort on its own,
 * in a neutral colour, because more effort is not better or worse.
 */
export default function RatingBreakdown({ averages = {}, labelWidth, barClass, short = false }) {
  return (
    <div className="flex flex-col gap-3">
      {QUALITY.map((c) => (
        <Meter key={c.key} label={short ? c.short : c.label} value={averages[c.key]} labelWidth={labelWidth} barClass={barClass} />
      ))}
      <div className="mt-1 flex flex-col gap-1.5 border-t border-line pt-3">
        <Meter
          label={short ? EFFORT.short : EFFORT.label}
          value={averages.effort}
          labelWidth={labelWidth}
          barClass={barClass}
          tone="neutral"
        />
        <p className="text-xs text-muted">
          {averages.effort ? `${effortLabel(averages.effort)} (1 = light, 5 = heavy). ` : ''}Not part of the overall score.
        </p>
      </div>
    </div>
  );
}
