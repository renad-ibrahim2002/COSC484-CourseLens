const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { User, Major, Review, MidtermRating, Resource, Bookmark, Vote, Course, University, EmailVerification } = require('../models');
const { validate } = require('../middleware/validate');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../utils/http');
const { reviewOut, resourceOut, courseOut } = require('../services/serializers');
const { viewerFlags } = require('../services/viewer');
const { BCRYPT_ROUNDS, passwordSchema, clearSessionCookies } = require('./auth');
const { authorLabelFor } = require('../utils/labels');
const { semesterIndex } = require('../utils/semesters');
const { LABELS } = require('../services/contentCheck');
const { withTransaction } = require('../db');
const { sendQueued } = require('../services/email');
const mailer = require('../services/mailer');
const { issueCode, checkCode, sendAllowance, logEvent, RESEND_COOLDOWN_MS, CODE_TTL_MS } = require('../services/verification');

const router = express.Router();
router.use(requireAuth);

/** What the automatic check matched, with a readable label, for the author's own held posts. */
const flagsOut = (flags = []) => flags.map((f) => ({ kind: f.kind, label: LABELS[f.kind] || f.kind, matches: f.matches }));

// Sidebar counts
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const uid = req.user._id;
    const [reviews, midterms, uploads, bookmarks, heldReviews, heldMidterms, heldUploads] = await Promise.all([
      Review.countDocuments({ userId: uid }),
      MidtermRating.countDocuments({ userId: uid }),
      Resource.countDocuments({ uploaderId: uid }),
      Bookmark.countDocuments({ userId: uid }),
      Review.countDocuments({ userId: uid, status: 'held' }),
      MidtermRating.countDocuments({ userId: uid, status: 'held' }),
      Resource.countDocuments({ uploaderId: uid, status: 'held' }),
    ]);
    // "waiting" = posts held by the automatic check until a moderator approves them.
    res.json({ reviews, midterms, uploads, bookmarks, waiting: { reviews: heldReviews, midterms: heldMidterms, uploads: heldUploads } });
  }),
);

router.get(
  '/reviews',
  asyncHandler(async (req, res) => {
    const [reviews, midterms] = await Promise.all([
      Review.find({ userId: req.user._id }).populate('courseId', 'code title').lean(),
      MidtermRating.find({ userId: req.user._id }).populate('courseId', 'code title').sort({ createdAt: -1 }).lean(),
    ]);
    reviews.sort((a, b) => semesterIndex(b.semester) - semesterIndex(a.semester) || b.createdAt - a.createdAt);
    res.json({
      reviews: reviews.map((r) => ({
        ...reviewOut({ ...r, courseId: r.courseId._id }, { viewer: req.user, course: r.courseId }),
        flagReason: r.status === 'held' ? r.flagReason : r.status === 'hidden' ? 'A moderator hid this review. It is not public.' : '',
        autoFlags: r.status === 'held' ? flagsOut(r.autoFlags) : [],
      })),
      midterms: midterms.map((m) => ({
        id: String(m._id),
        course: { id: String(m.courseId._id), code: m.courseId.code, title: m.courseId.title },
        semester: m.semester,
        section: m.section,
        assessment: m.assessment,
        ratings: m.ratings,
        comment: m.comment,
        status: m.status,
        flagReason: m.status === 'held' ? m.flagReason : m.status === 'hidden' ? 'A moderator hid this rating. It is not public.' : '',
        autoFlags: m.status === 'held' ? flagsOut(m.autoFlags) : [],
        createdAt: m.createdAt,
      })),
    });
  }),
);

router.get(
  '/uploads',
  asyncHandler(async (req, res) => {
    const docs = await Resource.find({ uploaderId: req.user._id }).sort({ createdAt: -1 }).populate('courseId', 'code title').lean();
    res.json({
      resources: docs.map((d) => ({
        ...resourceOut(d, { viewer: req.user }),
        flagReason: d.status === 'held' ? d.flagReason : d.status === 'hidden' ? 'A moderator hid this resource. It is not public.' : '',
        autoFlags: d.status === 'held' ? flagsOut(d.autoFlags) : [],
      })),
      stats: {
        uploads: docs.length,
        helpful: docs.reduce((s, d) => s + d.helpfulCount, 0),
        downloads: docs.reduce((s, d) => s + d.downloadCount, 0),
      },
    });
  }),
);

router.get(
  '/bookmarks',
  asyncHandler(async (req, res) => {
    const marks = await Bookmark.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    const ids = (t) => marks.filter((m) => m.targetType === t).map((m) => m.targetId);
    const [courses, reviews, resources] = await Promise.all([
      Course.find({ _id: { $in: ids('course') } }).lean(),
      Review.find({ _id: { $in: ids('review') }, status: 'published' })
        .populate('courseId', 'code title')
        .lean(),
      Resource.find({ _id: { $in: ids('resource') }, status: 'published' })
        .populate('courseId', 'code title')
        .lean(),
    ]);
    const rf = await viewerFlags(
      req.user,
      'resource',
      resources.map((r) => r._id),
    );
    const vf = await viewerFlags(
      req.user,
      'review',
      reviews.map((r) => r._id),
    );
    res.json({
      courses: courses.map(courseOut),
      reviews: reviews.map((r) => reviewOut({ ...r, courseId: r.courseId._id }, { viewer: req.user, flags: vf, course: r.courseId })),
      resources: resources.map((r) => resourceOut(r, { viewer: req.user, flags: rf })),
    });
  }),
);

// Account settings: name and major. The university is fixed by the email domain; email changes go through /me/email.
router.patch(
  '/',
  validate(z.object({ name: z.string().trim().min(2, 'Enter your full name').max(80), majorId: z.string().regex(/^[a-f\d]{24}$/i) })),
  asyncHandler(async (req, res) => {
    const major = await Major.findOne({ _id: req.body.majorId, universityId: req.user.universityId, archived: false });
    if (!major) throw new HttpError(400, 'Choose a major from your university');
    req.user.name = req.body.name;
    const majorChanged = String(req.user.majorId) !== String(major._id);
    req.user.majorId = major._id;
    await req.user.save();
    // New posts use the new major; existing reviews keep the label they were posted with.
    const university = await University.findById(req.user.universityId, { name: 1, shortName: 1 }).lean();
    res.json({ user: { ...req.user.toPublic(), university, major: { _id: major._id, name: major.name, code: major.code } }, majorChanged });
  }),
);

router.post(
  '/password',
  validate(
    z
      .object({
        currentPassword: z.string().min(1, 'Enter your current password'),
        newPassword: passwordSchema,
        confirmPassword: z.string(),
      })
      .refine((b) => b.newPassword === b.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),
  ),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) {
      throw new HttpError(400, 'Your current password is incorrect', [{ path: 'currentPassword', message: 'Incorrect password' }]);
    }
    user.passwordHash = await bcrypt.hash(req.body.newPassword, BCRYPT_ROUNDS);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // sign out other devices
    await user.save();
    res.json({ ok: true });
  }),
);

/* ---------- Email change: the new address must be verified before it replaces the old one ---------- */

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email').max(254);
const tooSoon = (retryAfter) => {
  const err = new HttpError(429, `Please wait ${retryAfter} seconds before requesting another code.`);
  err.extra = { code: 'RESEND_TOO_SOON', retryAfter };
  return err;
};

async function sendEmailChangeCode(user, newEmail) {
  if (!mailer.isEnabled()) {
    const err = new HttpError(503, 'Email is not configured on the server.');
    err.extra = { code: 'EMAIL_DISABLED' };
    throw err;
  }
  const allowance = await sendAllowance(newEmail, 'email_change');
  if (!allowance.ok) throw tooSoon(allowance.retryAfter);
  const result = await withTransaction((session) => issueCode({ userId: user._id, email: newEmail, purpose: 'email_change' }, session));
  await sendQueued(result.outboxId);
  logEvent('email_change_code_sent', { userId: user._id, email: newEmail });
  return result;
}

// Step 1: send a code to the new address. Needs the current password; the address must belong to the same university.
router.post(
  '/email',
  requireVerified,
  validate(z.object({ newEmail: emailSchema, password: z.string().min(1, 'Enter your password') })),
  asyncHandler(async (req, res) => {
    const { newEmail } = req.body;
    if (newEmail === req.user.email) {
      throw new HttpError(400, 'This is already your email', [{ path: 'newEmail', message: 'This is already your email' }]);
    }
    const university = await University.findById(req.user.universityId, { emailDomains: 1 }).lean();
    if (!university?.emailDomains.includes(newEmail.split('@')[1])) {
      throw new HttpError(400, 'Use another email address from your university', [
        { path: 'newEmail', message: 'Use another email address from your university' },
      ]);
    }
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(req.body.password, user.passwordHash))) {
      throw new HttpError(400, 'Incorrect password', [{ path: 'password', message: 'Incorrect password' }]);
    }
    if (await User.exists({ email: newEmail })) {
      throw new HttpError(409, 'Another account already uses this email', [
        { path: 'newEmail', message: 'Another account already uses this email' },
      ]);
    }
    const result = await sendEmailChangeCode(user, newEmail);
    res.json({
      pendingEmail: newEmail,
      resendAfter: RESEND_COOLDOWN_MS / 1000,
      ...(mailer.exposesCodes() ? { devCode: result.code } : {}),
    });
  }),
);

// Send a new code to the address waiting for confirmation (same 1-per-minute and hourly limits).
router.post(
  '/email/resend',
  requireVerified,
  asyncHandler(async (req, res) => {
    const pending = await EmailVerification.findOne({ userId: req.user._id, purpose: 'email_change', usedAt: null })
      .sort({ createdAt: -1 })
      .lean();
    if (!pending || pending.createdAt < new Date(Date.now() - 60 * 60 * 1000 - CODE_TTL_MS)) {
      throw new HttpError(400, 'Start the email change again.');
    }
    const result = await sendEmailChangeCode(req.user, pending.email);
    res.json({
      pendingEmail: pending.email,
      resendAfter: RESEND_COOLDOWN_MS / 1000,
      ...(mailer.exposesCodes() ? { devCode: result.code } : {}),
    });
  }),
);

// Step 2: confirm the code. Only now does the new address replace the old one.
router.post(
  '/email/verify',
  requireVerified,
  validate(
    z.object({
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter the 6-digit code'),
    }),
  ),
  asyncHandler(async (req, res) => {
    const record = await checkCode({ userId: req.user._id, purpose: 'email_change' }, req.body.code);
    if (await User.exists({ email: record.email, _id: { $ne: req.user._id } })) {
      throw new HttpError(409, 'Another account already uses this email');
    }
    req.user.email = record.email;
    await req.user.save();
    logEvent('email_changed', { userId: req.user._id, email: record.email });
    const [university, major] = await Promise.all([
      University.findById(req.user.universityId, { name: 1, shortName: 1 }).lean(),
      Major.findById(req.user.majorId, { name: 1, code: 1 }).lean(),
    ]);
    res.json({ user: { ...req.user.toPublic(), university, major } });
  }),
);

// Delete account: bookmarks and votes go; reviews and uploads stay, still anonymous.
router.delete(
  '/',
  validate(z.object({ password: z.string().min(1, 'Enter your password to confirm') })),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(req.body.password, user.passwordHash))) throw new HttpError(400, 'Incorrect password');
    const uid = user._id;
    const votes = await Vote.find({ userId: uid }).lean();
    await Promise.all([
      Bookmark.deleteMany({ userId: uid }),
      Vote.deleteMany({ userId: uid }),
      Review.updateMany({ userId: uid }, { userId: null }),
      MidtermRating.updateMany({ userId: uid }, { userId: null }),
      Resource.updateMany({ uploaderId: uid }, { uploaderId: null }),
    ]);
    for (const v of votes) {
      const Model = v.targetType === 'review' ? Review : Resource;
      await Model.updateOne({ _id: v.targetId }, { $inc: { helpfulCount: -1 } });
    }
    await User.deleteOne({ _id: uid });
    clearSessionCookies(res);
    res.json({ ok: true });
  }),
);

module.exports = router;
module.exports.authorLabelFor = authorLabelFor;
