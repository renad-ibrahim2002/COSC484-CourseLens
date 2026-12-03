/**
 * One-off, non-destructive migration to the rating criteria in utils/ratingCriteria.js.
 * Converts reviews still using difficulty / workload / usefulness / fairness / overall:
 *   usefulness, fairness   kept as they are
 *   effort                 average of difficulty and workload, rounded
 *   clarity, engagement    left empty (older reviews never asked); the overall score uses the criteria given
 *   recommend              yes if the old overall rating was 4 or 5
 * Then refreshes every affected course's rating summary. Safe to run more than once.
 *
 *   npm run migrate:ratings                      (uses MONGODB_URI from server/.env)
 *   MONGODB_URI="mongodb+srv://..." npm run migrate:ratings
 */
const env = require('../config/env');
const { connect, mongoose } = require('../db');
const { Review } = require('../models');
const { recalculateCourse } = require('../services/ratings');
const { overallOf } = require('../utils/ratingCriteria');

/** Pure conversion of one review's old ratings, exported for tests. */
function convertLegacy(old) {
  const ratings = {
    clarity: null,
    usefulness: old.usefulness ?? null,
    fairness: old.fairness ?? null,
    engagement: null,
    effort: typeof old.difficulty === 'number' && typeof old.workload === 'number' ? Math.round((old.difficulty + old.workload) / 2) : null,
  };
  ratings.overall = overallOf(ratings);
  return { ratings, recommend: typeof old.overall === 'number' ? old.overall >= 4 : null };
}

async function migrate() {
  const legacy = Review.collection.find({ 'ratings.difficulty': { $exists: true } }, { projection: { ratings: 1, courseId: 1 } });
  const courses = new Set();
  let converted = 0;
  for await (const doc of legacy) {
    const { ratings, recommend } = convertLegacy(doc.ratings || {});
    // Replacing the whole ratings object also drops the old difficulty and workload fields.
    await Review.collection.updateOne({ _id: doc._id }, { $set: { ratings, recommend } });
    courses.add(String(doc.courseId));
    converted += 1;
  }
  for (const id of courses) await recalculateCourse(id);
  return { converted, courses: courses.size };
}

if (require.main === module) {
  (async () => {
    await connect(env.mongoUri);
    const result = await migrate();
    console.log(`Converted ${result.converted} reviews; refreshed ${result.courses} course summaries.`);
    await mongoose.disconnect();
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { migrate, convertLegacy };
