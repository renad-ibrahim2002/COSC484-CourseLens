/**
 * End-of-course rating criteria.
 *
 * Four quality criteria, each 1-5 where higher is always better, chosen so they do not overlap:
 *   clarity     how clearly the course is taught and organised (lectures, materials, structure)
 *   usefulness  how valuable what you learn is for your degree or career
 *   fairness    whether assessments match what was taught and are graded transparently
 *   engagement  how interesting the course is
 * The overall score is their average, so it always points the same way ("higher = better course").
 *
 * Effort (1 = light, 5 = heavy) combines difficulty and workload, which measure much the same thing.
 * It is shown on its own and is NOT part of the overall score: a heavy course is not a worse course,
 * and some students look for a challenge while others need a lighter term.
 */
const QUALITY = ['clarity', 'usefulness', 'fairness', 'engagement'];
const EFFORT = 'effort';
const ALL = [...QUALITY, EFFORT];

const round1 = (n) => Math.round(n * 10) / 10;

/** Average of the quality criteria that were given (older reviews may lack some), to one decimal. */
function overallOf(ratings = {}) {
  const given = QUALITY.map((c) => ratings[c]).filter((v) => typeof v === 'number');
  return given.length ? round1(given.reduce((a, b) => a + b, 0) / given.length) : null;
}

module.exports = { QUALITY, EFFORT, ALL, overallOf, round1 };
