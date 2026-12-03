/**
 * End-of-course rating criteria (mirrors server/src/utils/ratingCriteria.js).
 * The four quality criteria are all "higher is better" and their average is the overall score.
 * Effort is shown separately: it is not good or bad, so it is not part of the score.
 */
export const QUALITY = [
  {
    key: 'clarity',
    label: 'Teaching clarity',
    short: 'Clarity',
    help: 'How clearly the course is explained and organised: lectures, materials, structure',
    low: 'Confusing',
    high: 'Very clear',
  },
  {
    key: 'usefulness',
    label: 'Usefulness',
    short: 'Usefulness',
    help: 'How valuable what you learn is for your degree or career',
    low: 'Not useful',
    high: 'Very useful',
  },
  {
    key: 'fairness',
    label: 'Assessment fairness',
    short: 'Fairness',
    help: 'Exams and assignments match what was taught, and grading is transparent',
    low: 'Unfair',
    high: 'Very fair',
  },
  {
    key: 'engagement',
    label: 'Engagement',
    short: 'Engagement',
    help: 'How interesting the course is and how well it keeps your attention',
    low: 'Dull',
    high: 'Very engaging',
  },
];

export const EFFORT = {
  key: 'effort',
  label: 'Effort required',
  short: 'Effort',
  help: 'How hard and time-consuming the course is, together: difficulty plus weekly workload',
  low: 'Light',
  high: 'Heavy',
};

const round1 = (n) => Math.round(n * 10) / 10;

/** Average of the quality ratings given so far, or null. */
export function overallOf(ratings = {}) {
  const given = QUALITY.map((c) => ratings[c.key]).filter((v) => typeof v === 'number');
  return given.length ? round1(given.reduce((a, b) => a + b, 0) / given.length) : null;
}

/** 1-5 effort as words: 1.4 -> "Light", 4.2 -> "Heavy". */
export function effortLabel(v) {
  if (!v) return '–';
  if (v < 1.5) return 'Very light';
  if (v < 2.5) return 'Light';
  if (v < 3.5) return 'Moderate';
  if (v < 4.5) return 'Heavy';
  return 'Very heavy';
}
