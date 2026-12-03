const { Schema, model } = require('mongoose');

const { overallOf } = require('../utils/ratingCriteria');

// New reviews must give every criterion (checked by the API); reviews written before the
// rating redesign may lack some criteria, so the schema allows null.
const ratingField = { type: Number, min: 1, max: 5, default: null };

// What the automatic check matched (services/contentCheck.js), shown to the author and to moderators.
const autoFlagSchema = new Schema({ kind: String, matches: [String] }, { _id: false });

const reviewSchema = new Schema(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    universityId: { type: Schema.Types.ObjectId, ref: 'University', required: true },
    // Never returned by the public API (NFR-03). Null after the author deletes their account.
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authorLabel: { type: String, required: true }, // e.g. "Computer Science student"
    semester: { type: String, required: true },
    // See utils/ratingCriteria.js. overall is calculated (average of the four quality criteria), never entered.
    ratings: {
      practical: ratingField,
      usefulness: ratingField,
      fairness: ratingField,
      engagement: ratingField,
      // Descriptive, not part of the overall score.
      difficulty: ratingField,
      workload: ratingField,
      overall: { type: Number, min: 1, max: 5, default: null },
    },
    // "Would you recommend this course?" asked directly rather than guessed from the score.
    recommend: { type: Boolean, default: null },
    text: { type: String, default: '', maxlength: 2000 },
    recommendations: {
      takeBefore: [{ type: Schema.Types.ObjectId, ref: 'Course' }],
      takeTogether: [{ type: Schema.Types.ObjectId, ref: 'Course' }],
      avoidTogether: [{ type: Schema.Types.ObjectId, ref: 'Course' }],
    },
    helpfulCount: { type: Number, default: 0 },
    status: { type: String, enum: ['published', 'held', 'hidden'], default: 'published', index: true },
    flagReason: { type: String, default: '' },
    autoFlags: { type: [autoFlagSchema], default: [] },
    // Matches a moderator already approved, so editing the post later does not hold it again for them.
    approvedMatches: { type: [String], default: [] },
  },
  { timestamps: true },
);
reviewSchema.pre('validate', function setOverall() {
  if (this.ratings) this.ratings.overall = overallOf(this.ratings);
});

reviewSchema.index({ userId: 1, courseId: 1, semester: 1 }, { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } });
reviewSchema.index({ courseId: 1, status: 1, helpfulCount: -1 });
reviewSchema.index({ text: 'text' });

module.exports = model('Review', reviewSchema);
