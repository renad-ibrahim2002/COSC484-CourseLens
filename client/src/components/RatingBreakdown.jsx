import { Meter } from './ui';
import { DIFFICULTY, QUALITY, WORKLOAD, difficultyLabel, workloadLabel } from '../lib/ratings';

/**
 * The four scored criteria (their average is the overall score), then difficulty and workload on
 * their own, in a neutral colour, because harder or heavier is not better or worse.
 */
export default function RatingBreakdown({ averages = {}, labelWidth, barClass, short = false }) {
  const label = (c) => (short ? c.short : c.label);
  return (
    <div className="flex flex-col gap-3">
      {QUALITY.map((c) => (
        <Meter key={c.key} label={label(c)} value={averages[c.key]} labelWidth={labelWidth} barClass={barClass} />
      ))}
      <div className="mt-1 flex flex-col gap-3 border-t border-line pt-3">
        <Meter label={label(DIFFICULTY)} value={averages.difficulty} labelWidth={labelWidth} barClass={barClass} tone="neutral" />
        <Meter label={label(WORKLOAD)} value={averages.workload} labelWidth={labelWidth} barClass={barClass} tone="neutral" />
        <p className="text-xs text-muted">
          {averages.difficulty || averages.workload
            ? `${difficultyLabel(averages.difficulty)} difficulty, ${workloadLabel(averages.workload).toLowerCase()} workload (5 = hardest, heaviest). `
            : ''}
          Not part of the overall score.
        </p>
      </div>
    </div>
  );
}
