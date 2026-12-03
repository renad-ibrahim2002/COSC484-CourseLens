/**
 * End-of-course rating criteria (mirrors server/src/utils/ratingCriteria.js). All of them are about the
 * course itself, not whoever teaches it. The four quality criteria are "higher is better" and their
 * average is the overall score. Difficulty and workload are shown separately: harder or heavier is not
 * worse, so they are not part of the score.
 */
export const QUALITY = [
  {
    key: 'practical',
    label: 'Hands-on practice',
    short: 'Practice',
    help: 'How much practical work the course builds in: labs, projects, exercises, case studies',
    low: 'None',
    high: 'A lot',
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
    help: 'Exams and assignments match the course content, and grading is transparent',
    low: 'Unfair',
    high: 'Very fair',
  },
  {
    key: 'engagement',
    label: 'Engagement',
    short: 'Engagement',
    help: 'How interesting the subject and its material are',
    low: 'Dull',
    high: 'Very engaging',
  },
];

export const DIFFICULTY = {
  key: 'difficulty',
  label: 'Difficulty',
  short: 'Difficulty',
  help: 'How hard the material is to understand and master',
  low: 'Easy',
  high: 'Very hard',
};

export const WORKLOAD = {
  key: 'workload',
  label: 'Workload',
  short: 'Workload',
  help: 'How much time it takes outside class each week',
  low: 'Light',
  high: 'Very heavy',
};

export const DESCRIPTIVE = [DIFFICULTY, WORKLOAD];

const round1 = (n) => Math.round(n * 10) / 10;

/** Average of the quality ratings given so far, or null. */
export function overallOf(ratings = {}) {
  const given = QUALITY.map((c) => ratings[c.key]).filter((v) => typeof v === 'number');
  return given.length ? round1(given.reduce((a, b) => a + b, 0) / given.length) : null;
}

const bucket = (v, words) => {
  if (!v) return '–';
  return words[Math.min(4, Math.max(0, Math.round(v) - 1))];
};
/** 1-5 difficulty as words: 1.4 -> "Very easy", 4.2 -> "Hard". */
export const difficultyLabel = (v) => bucket(v, ['Very easy', 'Easy', 'Moderate', 'Hard', 'Very hard']);
/** 1-5 workload as words: 2.2 -> "Light", 4.6 -> "Very heavy". */
export const workloadLabel = (v) => bucket(v, ['Very light', 'Light', 'Moderate', 'Heavy', 'Very heavy']);
