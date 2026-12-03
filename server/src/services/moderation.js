const { Report, Counter } = require('../models');
const { LABELS } = require('./contentCheck');

/** Files an automatic report so held content shows up in the moderation queue. */
async function autoReport({ targetType, target, reason, comment }) {
  const existing = await Report.findOne({ targetType, targetId: target._id, reporterId: null, status: 'open' });
  if (existing) {
    // The author edited it and it is still flagged: keep one report, with the latest findings.
    if (comment && existing.comment !== comment) await Report.updateOne({ _id: existing._id }, { comment, reason });
    return existing;
  }
  return Report.create({
    number: await Counter.next('report'),
    reporterId: null,
    targetType,
    targetId: target._id,
    universityId: target.universityId,
    courseId: target.courseId,
    reason,
    comment: comment || 'Automatic check',
  });
}

/** Closes open reports when the content itself is deleted by its author. */
function closeReportsFor(targetType, targetId) {
  return Report.updateMany({ targetType, targetId, status: 'open' }, { status: 'dismissed', handledAt: new Date() });
}

/** "Automatic check: profanity (“f*ck”); a person's name (“Dr Smith”)" */
function describeFlags(flags = []) {
  if (!flags.length) return '';
  const parts = flags.map((f) => `${LABELS[f.kind] || f.kind} (${f.matches.map((m) => `“${m}”`).join(', ')})`);
  return `Automatic check: ${parts.join('; ')}`;
}

/**
 * Applies an automatic content check to a review, mid-term rating or resource before it is saved:
 * flagged posts are held for a moderator, clean ones are published. Wording a moderator already
 * approved on this post is ignored, and a post a moderator hid stays hidden.
 * Returns the effective check ({ flagged, reason, flags, message }).
 */
function applyCheck(doc, check) {
  const approved = new Set((doc.approvedMatches || []).map((m) => m.toLowerCase()));
  const flags = check.flags
    .map((f) => ({ kind: f.type, matches: f.matches.filter((m) => !approved.has(m.toLowerCase())) }))
    .filter((f) => f.matches.length);
  const flagged = flags.length > 0;
  const effective = { ...check, flagged, flags, reason: flagged ? flags[0].kind : null, message: flagged ? check.message : '' };
  if (doc.status !== 'hidden' || doc.isNew) doc.status = flagged ? 'held' : 'published';
  doc.flagReason = flagged ? check.message : '';
  doc.autoFlags = flags;
  return effective;
}

/** After saving: file (or refresh) the automatic report, or close it if an edit removed the problem. */
async function syncAutoReport(targetType, doc, check) {
  if (check.flagged) {
    return autoReport({ targetType, target: doc, reason: check.reason, comment: describeFlags(check.flags) });
  }
  return Report.updateMany(
    { targetType, targetId: doc._id, reporterId: null, status: 'open' },
    { status: 'dismissed', handledAt: new Date(), comment: 'Automatic check: the author edited the post and it now passes.' },
  );
}

module.exports = { autoReport, closeReportsFor, applyCheck, syncAutoReport, describeFlags };
