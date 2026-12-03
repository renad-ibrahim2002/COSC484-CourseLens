const { app, request, startDb, stopDb, clearDb, fixtures, loginAs, goodReview, M } = require('../helpers');
const { termOf } = require('../../src/utils/semesters');

let fx;
beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  fx = await fixtures();
});

const postReview = (agent, text, extra = {}) => agent.post(`/api/courses/${fx.web._id}/reviews`).send(goodReview({ text, ...extra }));
const publicReviews = async () => (await request(app).get(`/api/courses/${fx.web._id}/reviews`)).body.total;
const caseFor = async (targetId) => String((await M.Report.findOne({ targetId, reporterId: null }))._id);

describe('reviews with unprofessional wording wait for approval', () => {
  test.each([
    ['profanity', 'This course is f*cking hard but worth it.'],
    ['names_person', 'Dr. Smith marks harshly; ask Fatima for her notes.'],
    ['contact_info', 'Message me at notes.seller@gmail.com for past papers.'],
    ['offensive', 'Whoever designed these labs is an idiot.'],
  ])('%s is held, kept off the course page and sent to the moderation queue', async (kind, text) => {
    const agent = await loginAs('student@aubh.edu.bh');
    const res = await postReview(agent, text);
    expect(res.status).toBe(201);
    expect(res.body.held).toBe(true);
    expect(res.body.message).toMatch(/Waiting for moderator approval/);
    expect(await publicReviews()).toBe(0);

    const review = await M.Review.findById(res.body.review.id).lean();
    expect(review.status).toBe('held');
    expect(review.autoFlags.map((f) => f.kind)).toContain(kind);

    const report = await M.Report.findOne({ targetId: review._id });
    expect(report).toMatchObject({ reporterId: null, status: 'open' });
    expect(report.comment).toMatch(/^Automatic check: /);
  });

  test('normal course feedback is published straight away', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const res = await postReview(agent, 'Labs take about 6 hours a week; the instructor explains clearly and the TA is helpful.');
    expect(res.body.held).toBe(false);
    expect(await publicReviews()).toBe(1);
    expect(await M.Report.countDocuments()).toBe(0);
  });

  test('the author sees the review is waiting, and why, in My reviews and the account summary', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    await postReview(agent, 'Prof Ahmed rushes every lecture.');
    const summary = (await agent.get('/api/me/summary')).body;
    expect(summary.waiting).toEqual({ reviews: 1, midterms: 0, uploads: 0 });

    const [mine] = (await agent.get('/api/me/reviews')).body.reviews;
    expect(mine.status).toBe('held');
    expect(mine.flagReason).toMatch(/Waiting for moderator approval.*a person's name/);
    expect(mine.autoFlags).toEqual([{ kind: 'names_person', label: "a person's name", matches: ['Prof Ahmed'] }]);
  });

  test('editing out the problem publishes the review and closes the automatic report', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const { body } = await postReview(agent, 'The labs are sh1t but the project is great.');
    const edited = await agent
      .patch(`/api/reviews/${body.review.id}`)
      .send(goodReview({ text: 'The labs are rough but the project is great.' }));
    expect(edited.body.held).toBe(false);
    expect(await publicReviews()).toBe(1);
    expect(await M.Report.findOne({ targetId: body.review.id })).toMatchObject({ status: 'dismissed' });
    expect((await agent.get('/api/me/summary')).body.waiting.reviews).toBe(0);
  });
});

describe('moderator and admin approval', () => {
  test('the case shows what was matched; approving publishes it and remembers the approved wording', async () => {
    const author = await loginAs('student@aubh.edu.bh');
    const { body } = await postReview(author, 'Ask Fatima in the study group, she explains recursion well.');
    const caseId = await caseFor(body.review.id);

    const mod = await loginAs('mod@aubh.edu.bh');
    const c = (await mod.get(`/api/moderation/cases/${caseId}`)).body.case;
    expect(c.target.status).toBe('held');
    expect(c.target.autoFlag).toBe("Automatic check: a person's name (“Fatima”)");
    expect(c.target.autoMatches).toEqual(['Fatima']);
    const queue = (await mod.get('/api/moderation/queue')).body.items;
    expect(queue[0]).toMatchObject({ reasonLabel: 'Names a person' });

    const ok = await mod.post(`/api/moderation/cases/${caseId}/decision`).send({ action: 'dismiss', note: 'Classmate, not staff' });
    expect(ok.status).toBe(200);
    expect(await publicReviews()).toBe(1);
    const approved = await M.Review.findById(body.review.id).lean();
    expect(approved).toMatchObject({ status: 'published', approvedMatches: ['Fatima'] });

    // Fixing a typo later does not send the same wording back to the queue...
    const typo = await author
      .patch(`/api/reviews/${body.review.id}`)
      .send(goodReview({ text: 'Ask Fatima in the study group; she explains recursion well.' }));
    expect(typo.body.held).toBe(false);
    // ...but new problem wording is held again.
    const worse = await author.patch(`/api/reviews/${body.review.id}`).send(goodReview({ text: 'Ask Fatima. The exam was bullshit.' }));
    expect(worse.body.held).toBe(true);
    expect((await M.Review.findById(body.review.id).lean()).autoFlags).toEqual([{ kind: 'profanity', matches: ['bullshit'] }]);
  });

  test('admins can approve too, and rejecting keeps the review private', async () => {
    const author = await loginAs('student@aubh.edu.bh');
    const first = await postReview(author, 'This course is a joke and he is lazy.');
    const second = await postReview(author, 'Call me on 3912 3456 for help.', { semester: 'Fall 2025' });

    const admin = await loginAs('admin@aubh.edu.bh');
    const reject = await admin
      .post(`/api/moderation/cases/${await caseFor(first.body.review.id)}/decision`)
      .send({ action: 'hide', note: 'Personal attack' });
    expect(reject.status).toBe(200);
    expect((await M.Review.findById(first.body.review.id)).status).toBe('hidden');

    const approve = await admin
      .post(`/api/moderation/cases/${await caseFor(second.body.review.id)}/decision`)
      .send({ action: 'dismiss', note: 'Fine' });
    expect(approve.status).toBe(200);
    expect(await publicReviews()).toBe(1);
  });
});

describe('mid-semester comments and resources are checked too', () => {
  test('a mid-semester comment that names a person is held', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const res = await agent.post(`/api/courses/${fx.web._id}/midterms`).send({
      assessment: 'midterm',
      semester: termOf(),
      section: 'Section 01',
      ratings: { pace: 4, workload: 4, clarity: 3, fairness: 4 },
      comment: 'TA Ali grades very fast.',
    });
    expect(res.body.held).toBe(true);
    const [m] = (await agent.get('/api/me/reviews')).body.midterms;
    expect(m).toMatchObject({ status: 'held', autoFlags: [{ kind: 'names_person' }] });
    expect((await agent.get('/api/me/summary')).body.waiting.midterms).toBe(1);
  });

  test('resources are held on upload, and edits are checked as well', async () => {
    const agent = await loginAs('student@aubh.edu.bh');
    const tip = (extra) =>
      agent.post('/api/resources').send({
        courseId: String(fx.web._id),
        type: 'tips',
        title: 'How to pass the final',
        description: '',
        semester: 'Spring 2026',
        tags: ['final'],
        text: 'Do every past paper twice.',
        confirmOwnership: true,
        ...extra,
      });
    const held = await tip({ description: 'Past papers at www.example.com' });
    expect(held.body.held).toBe(true);
    expect((await M.Resource.findById(held.body.resource.id)).status).toBe('held');
    expect(
      (
        await request(app)
          .get('/api/resources')
          .query({ courseId: String(fx.web._id) })
      ).body.total,
    ).toBe(0);
    const [upload] = (await agent.get('/api/me/uploads')).body.resources;
    expect(upload).toMatchObject({ status: 'held', autoFlags: [{ kind: 'contact_info' }] });

    const clean = await tip({ title: 'Exam tips' });
    expect(clean.body.held).toBe(false);
    const edited = await agent.patch(`/api/resources/${clean.body.resource.id}`).send({
      type: 'tips',
      title: 'Exam tips (damn useful)',
      description: '',
      semester: 'Spring 2026',
      tags: ['final'],
    });
    expect(edited.body.held).toBe(true);
    expect((await M.Resource.findById(clean.body.resource.id)).status).toBe('held');
  });
});
