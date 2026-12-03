/**
 * Non-destructive migration to the rating criteria in utils/ratingCriteria.js. Handles reviews in
 * either earlier format:
 *   original   difficulty / workload / usefulness / fairness / overall (student-picked)
 *              -> difficulty, workload, usefulness and fairness kept; practical and engagement left empty;
 *                 recommend = yes if the old overall rating was 4 or 5
 *   interim    clarity / usefulness / fairness / engagement / effort
 *              -> clarity dropped (it depended on the instructor); usefulness, fairness, engagement kept;
 *                 effort (difficulty and workload combined) kept as both difficulty and workload
 * The overall score is recalculated from the quality criteria given, then every affected course summary is
 * refreshed. Safe to run more than once.
 *
 *   npm run migrate:ratings                      (uses MONGODB_URI from server/.env)
 *   MONGODB_URI="mongodb+srv://..." npm run migrate:ratings
 */
const env = require('../config/env');
const { connect, mongoose } = require('../db');
const { Review } = require('../models');
const { recalculateCourse } = require('../services/ratings');
const { overallOf } = require('../utils/ratingCriteria');

const num = (v) => (typeof v === 'number' ? v : null);

/** True for reviews not yet in the current format. */
const isLegacy = (r = {}) => 'clarity' in r || 'effort' in r || (!('practical' in r) && 'difficulty' in r);

/** Pure conversion of one review's ratings, exported for tests. Returns { ratings, recommend? }. */
function convertLegacy(old = {}) {
  const interim = 'clarity' in old || 'effort' in old;
  const ratings = {
    practical: num(old.practical),
    usefulness: num(old.usefulness),
    fairness: num(old.fairness),
    engagement: num(old.engagement),
    difficulty: interim ? num(old.effort) : num(old.difficulty),
    workload: interim ? num(old.effort) : num(old.workload),
  };
  ratings.overall = overallOf(ratings);
  const out = { ratings };
  if (!interim && typeof old.overall === 'number') out.recommend = old.overall >= 4;
  return out;
}

async function migrate() {
  const cursor = Review.collection.find(
    {
      $or: [{ 'ratings.clarity': { $exists: true } }, { 'ratings.effort': { $exists: true } }, { 'ratings.practical': { $exists: false } }],
    },
    { projection: { ratings: 1, courseId: 1, recommend: 1 } },
  );
  const courses = new Set();
  let converted = 0;
  for await (const doc of cursor) {
    if (!isLegacy(doc.ratings)) continue;
    const { ratings, recommend } = convertLegacy(doc.ratings);
    // Replacing the whole ratings object also drops fields that are no longer used.
    const set = { ratings };
    if (recommend !== undefined && typeof doc.recommend !== 'boolean') set.recommend = recommend;
    await Review.collection.updateOne({ _id: doc._id }, { $set: set });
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

module.exports = { migrate, convertLegacy, isLegacy };
