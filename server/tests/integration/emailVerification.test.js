const { app, request, startDb, stopDb, clearDb, fixtures, loginAs, goodReview, PASSWORD, M } = require('../helpers');
const env = require('../../src/config/env');
const { sentMail, memoryControl } = require('../../src/services/mailer');
const { processOutbox } = require('../../src/services/email');
const { hashCode } = require('../../src/services/verification');

let fx;
beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  fx = await fixtures();
  sentMail.length = 0;
  memoryControl.failNext = 0;
});

const NEW = 'sara@aubh.edu.bh';
const register = (email = NEW) =>
  request(app)
    .post('/api/auth/register')
    .send({ name: 'Sara Ali', email, majorId: String(fx.cs._id), password: 'Password1', agree: true });
const lastCode = () => sentMail.at(-1).text.match(/\b(\d{6})\b/)[1];
const verify = (code, email = NEW, agent = request(app)) => agent.post('/api/auth/verify-email').send({ email, code });
const wrongCode = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');
/** Moves every code for this address back in time, e.g. to get past the 1-minute resend limit. */
const ageCodes = (ms, email = NEW) =>
  M.EmailVerification.collection.updateMany({ email }, [{ $set: { createdAt: { $subtract: ['$createdAt', ms] } } }]);

describe('sign-up verification code', () => {
  test('registering sends one code to the right address, in plain text', async () => {
    const res = await register('Sara@AUBH.edu.bh');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: NEW, verificationRequired: true, resendAfter: 60 });
    expect(res.body.devCode).toBeUndefined(); // codes are never returned outside local console mode
    expect(sentMail).toHaveLength(1);
    const [mail] = sentMail;
    expect(mail.to).toBe(NEW);
    expect(mail.subject).toMatch(/^Your CourseLens verification code: \d{6}$/);
    expect(mail.text).toMatch(/expires in 15 minutes/);
    expect(mail.text).toMatch(/didn't sign up/);
    expect(mail.html).toBeUndefined();
    expect(mail.subject).toContain(lastCode());

    const user = await M.User.findOne({ email: NEW });
    expect(user.isVerified).toBe(false);
    const outbox = await M.EmailOutbox.findOne({ to: NEW });
    expect(outbox).toMatchObject({ status: 'sent', attempts: 1 });
  });

  test('the correct code verifies the account and signs the user in', async () => {
    await register();
    const agent = request.agent(app);
    const res = await verify(lastCode(), NEW, agent);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: NEW, isVerified: true });
    expect((await M.User.findOne({ email: NEW })).isVerified).toBe(true);
    expect((await agent.get('/api/auth/me')).body.user.isVerified).toBe(true);
  });

  test('a wrong code is refused and counted', async () => {
    await register();
    const res = await verify(wrongCode(lastCode()));
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_CODE', attemptsLeft: 4 });
    expect(res.body.error).toMatch(/4 attempts left/);
    expect((await M.EmailVerification.findOne({ email: NEW })).attempts).toBe(1);
    expect((await M.User.findOne({ email: NEW })).isVerified).toBe(false);
  });

  test('an expired code is refused', async () => {
    await register();
    await M.EmailVerification.updateMany({ email: NEW }, { expiresAt: new Date(Date.now() - 1000) });
    const res = await verify(lastCode());
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CODE_EXPIRED');
    expect((await M.User.findOne({ email: NEW })).isVerified).toBe(false);
  });

  test('allows five attempts; the sixth is refused even with the right code', async () => {
    await register();
    const code = lastCode();
    for (let i = 1; i <= 5; i += 1) {
      const res = await verify(wrongCode(code));
      expect(res.status).toBe(400);
      expect(res.body.attemptsLeft).toBe(5 - i);
    }
    const sixth = await verify(code);
    expect(sixth.status).toBe(429);
    expect(sixth.body.code).toBe('TOO_MANY_ATTEMPTS');
    expect((await M.User.findOne({ email: NEW })).isVerified).toBe(false);
  });

  test('a used code cannot be used again', async () => {
    await register();
    const code = lastCode();
    expect((await verify(code)).status).toBe(200);
    const again = await verify(code);
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('CODE_USED');
  });

  test('resending replaces the old code and respects the 1-minute limit', async () => {
    await register();
    const first = lastCode();

    // Within a minute: same response, but nothing is sent.
    const tooSoon = await request(app).post('/api/auth/resend-verification').send({ email: NEW });
    expect(tooSoon.status).toBe(200);
    expect(sentMail).toHaveLength(1);

    await ageCodes(61 * 1000);
    const resent = await request(app).post('/api/auth/resend-verification').send({ email: NEW });
    expect(resent.status).toBe(200);
    expect(sentMail).toHaveLength(2);
    const second = lastCode();

    // The old code no longer works; the new one does.
    if (first !== second) expect((await verify(first)).body.code).toBe('INVALID_CODE');
    expect(await M.EmailVerification.countDocuments({ email: NEW, cancelledAt: { $ne: null } })).toBe(1);
    expect((await verify(second)).status).toBe(200);
  });

  test('sends at most five codes an hour to one address', async () => {
    await register();
    for (let i = 0; i < 6; i += 1) {
      await ageCodes(61 * 1000);
      await request(app).post('/api/auth/resend-verification').send({ email: NEW });
    }
    expect(sentMail).toHaveLength(5);
    expect(await M.EmailVerification.countDocuments({ email: NEW })).toBe(5);
  });

  test('unknown, unverified and verified emails get identical resend responses', async () => {
    await register();
    await ageCodes(61 * 1000);
    const strip = (res) => ({ status: res.status, body: res.body });
    const real = strip(await request(app).post('/api/auth/resend-verification').send({ email: NEW }));
    const unknown = strip(await request(app).post('/api/auth/resend-verification').send({ email: 'nobody@aubh.edu.bh' }));
    const verified = strip(await request(app).post('/api/auth/resend-verification').send({ email: 'student@aubh.edu.bh' }));
    expect(unknown).toEqual(real);
    expect(verified).toEqual(real);
    expect(sentMail.map((m) => m.to)).toEqual([NEW, NEW]); // only the unverified account got a code
  });

  test('unverified users can log in but cannot post until they verify', async () => {
    await register();
    const code = lastCode();
    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({ email: NEW, password: 'Password1' });
    expect(login.status).toBe(200);
    expect(login.body.user.isVerified).toBe(false);
    expect((await agent.get('/api/auth/me')).body.user.email).toBe(NEW);

    const blocked = [
      await agent.post(`/api/courses/${fx.web._id}/reviews`).send(goodReview()),
      await agent.post('/api/reports').send({ targetType: 'course', targetId: String(fx.web._id), reason: 'Spam' }),
      await agent.post('/api/suggestions/course').send({ code: 'COSC 499', title: 'Special Topics' }),
    ];
    for (const res of blocked) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    }
    expect(await M.Review.countDocuments({ courseId: fx.web._id })).toBe(0);

    expect((await verify(code, NEW, agent)).status).toBe(200);
    expect((await agent.post(`/api/courses/${fx.web._id}/reviews`).send(goodReview())).status).toBe(201);
  });

  test('the database stores only a keyed hash of the code', async () => {
    await register();
    const code = lastCode();
    const record = await M.EmailVerification.findOne({ email: NEW }).lean();
    expect(JSON.stringify(record)).not.toContain(code);
    expect(record.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(record.codeHash).toBe(hashCode(String(record._id), code));
    expect(record).toMatchObject({ attempts: 0, usedAt: null, purpose: 'signup' });
    expect(Math.abs(record.expiresAt - record.createdAt - 15 * 60 * 1000)).toBeLessThan(2000);
    // The code is never stored in plain text anywhere else either, apart from the queued email itself.
    expect(JSON.stringify(await M.User.findOne({ email: NEW }).lean())).not.toContain(code);
  });
});

describe('email outbox', () => {
  test('a failed send is kept, retried with back-off and then delivered', async () => {
    memoryControl.failNext = 1;
    expect((await register()).status).toBe(201); // registration still succeeds
    expect(sentMail).toHaveLength(0);
    let msg = await M.EmailOutbox.findOne({ to: NEW });
    expect(msg).toMatchObject({ status: 'pending', attempts: 1, lastError: 'Simulated send failure' });
    const delay = msg.nextAttemptAt - Date.now();
    expect(delay).toBeGreaterThan(55 * 1000);
    expect(delay).toBeLessThanOrEqual(60 * 1000);

    expect(await processOutbox()).toBe(0); // not due yet
    await M.EmailOutbox.updateOne({ _id: msg._id }, { nextAttemptAt: new Date(Date.now() - 1000) });
    await processOutbox();
    msg = await M.EmailOutbox.findById(msg._id);
    expect(msg).toMatchObject({ status: 'sent', attempts: 2, lastError: null });
    expect(sentMail).toHaveLength(1);
  });

  test('gives up after six attempts and keeps the last error', async () => {
    memoryControl.failNext = 10;
    await register();
    const id = (await M.EmailOutbox.findOne({ to: NEW }))._id;
    const delays = [];
    for (let i = 0; i < 5; i += 1) {
      const msg = await M.EmailOutbox.findById(id);
      delays.push(Math.round((msg.nextAttemptAt - msg.updatedAt) / 60000));
      await M.EmailOutbox.updateOne({ _id: id }, { nextAttemptAt: new Date(Date.now() - 1000) });
      await processOutbox();
    }
    expect(delays).toEqual([1, 2, 4, 8, 16]);
    const msg = await M.EmailOutbox.findById(id);
    expect(msg).toMatchObject({ status: 'failed', attempts: 6, lastError: 'Simulated send failure' });
  });
});

describe('email settings', () => {
  test('registration returns 503 EMAIL_DISABLED when no email transport is configured', async () => {
    const saved = env.mailTransport;
    env.mailTransport = 'none';
    try {
      const res = await register();
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('EMAIL_DISABLED');
      expect(await M.User.countDocuments({ email: NEW })).toBe(0);
    } finally {
      env.mailTransport = saved;
    }
  });

  test('SKIP_EMAIL_VERIFICATION verifies new accounts straight away', async () => {
    const saved = env.skipEmailVerification;
    env.skipEmailVerification = true;
    try {
      const res = await register();
      expect(res.status).toBe(201);
      expect(res.body.user.isVerified).toBe(true);
      expect(sentMail).toHaveLength(0);
    } finally {
      env.skipEmailVerification = saved;
    }
  });

  test('existing verified accounts keep working without a code', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    expect((await agent.post(`/api/courses/${fx.web._id}/reviews`).send(goodReview())).status).toBe(201);
  });
});

describe('changing email', () => {
  test('the new address must be verified before it replaces the old one', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const start = await agent.post('/api/me/email').send({ newEmail: 'student.new@aubh.edu.bh', password: PASSWORD });
    expect(start.status).toBe(200);
    expect(start.body.pendingEmail).toBe('student.new@aubh.edu.bh');
    expect(sentMail.at(-1).to).toBe('student.new@aubh.edu.bh');
    // Not changed yet.
    expect((await M.User.findById(fx.users.student._id)).email).toBe('student@aubh.edu.bh');

    const wrong = await agent.post('/api/me/email/verify').send({ code: wrongCode(lastCode()) });
    expect(wrong.body.code).toBe('INVALID_CODE');
    const ok = await agent.post('/api/me/email/verify').send({ code: lastCode() });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('student.new@aubh.edu.bh');
    await loginAs('student.new@aubh.edu.bh');
  });

  test('refuses other universities, a wrong password and addresses already in use', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const other = await agent.post('/api/me/email').send({ newEmail: 'me@ou.edu.bh', password: PASSWORD });
    expect(other.status).toBe(400);
    const badPw = await agent.post('/api/me/email').send({ newEmail: 'x@aubh.edu.bh', password: 'wrong' });
    expect(badPw.status).toBe(400);
    const taken = await agent.post('/api/me/email').send({ newEmail: 'student2@aubh.edu.bh', password: PASSWORD });
    expect(taken.status).toBe(409);
    expect(sentMail).toHaveLength(0);
  });
});
