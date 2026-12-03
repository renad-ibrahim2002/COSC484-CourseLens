/**
 * End-of-course rating criteria. All are about the course itself, not whoever teaches it.
 *
 * Four quality criteria, each 1-5 where higher is always better, chosen so they do not overlap:
 *   practical   hands-on practice built into the course: labs, projects, exercises, case studies
 *   usefulness  how valuable what you learn is for your degree or career
 *   fairness    whether assessments match the course content and are graded transparently
 *   engagement  how interesting the subject and its material are
 * The overall score is their average, so it always points the same way ("higher = better course").
 *
 * Two descriptive scales are shown separately and are NOT part of the overall score, because a
 * harder or heavier course is not a worse course (some students want a challenge, others a lighter term):
 *   difficulty  how hard the material is to understand and master (1 = easy, 5 = very hard)
 *   workload    how much time it takes outside class each week (1 = light, 5 = very heavy)
 */
const QUALITY = ['practical', 'usefulness', 'fairness', 'engagement'];
const DESCRIPTIVE = ['difficulty', 'workload'];
const ALL = [...QUALITY, ...DESCRIPTIVE];

const round1 = (n) => Math.round(n * 10) / 10;

/** Average of the quality criteria that were given (older reviews may lack some), to one decimal. */
function overallOf(ratings = {}) {
  const given = QUALITY.map((c) => ratings[c]).filter((v) => typeof v === 'number');
  return given.length ? round1(given.reduce((a, b) => a + b, 0) / given.length) : null;
}

module.exports = { QUALITY, DESCRIPTIVE, ALL, overallOf, round1 };
