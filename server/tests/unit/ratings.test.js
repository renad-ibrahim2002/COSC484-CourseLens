const { summarize, countCombos } = require('../../src/services/ratings');
const { overallOf } = require('../../src/utils/ratingCriteria');
const { convertLegacy } = require('../../src/scripts/migrateRatings');

/** A review whose four quality criteria all equal q (so its overall score is q). */
const r = (q, extra = {}, recommend = q >= 4) => {
  const ratings = { clarity: q, usefulness: q, fairness: q, engagement: q, effort: 3, ...extra };
  return { ratings: { ...ratings, overall: overallOf(ratings) }, recommend, semester: 'Fall 2025' };
};

describe('overallOf', () => {
  test('is the average of the four quality criteria and ignores effort', () => {
    expect(overallOf({ clarity: 5, usefulness: 4, fairness: 3, engagement: 4, effort: 1 })).toBe(4);
    expect(overallOf({ clarity: 5, usefulness: 4, fairness: 3, engagement: 4, effort: 5 })).toBe(4);
    expect(overallOf({ clarity: 5, usefulness: 4, fairness: 4, engagement: 4 })).toBe(4.3);
  });

  test('uses only the criteria that were given (older reviews)', () => {
    expect(overallOf({ clarity: null, usefulness: 5, fairness: 4, engagement: null })).toBe(4.5);
    expect(overallOf({})).toBeNull();
  });
});

describe('summarize (FR-04)', () => {
  test('returns zeros for a course with no reviews', () => {
    expect(summarize([])).toEqual({
      count: 0,
      averages: { clarity: 0, usefulness: 0, fairness: 0, engagement: 0, effort: 0, overall: 0 },
      distribution: [0, 0, 0, 0, 0],
      recommendPct: 0,
      semesters: 0,
    });
  });

  test('averages each criterion to one decimal place; effort stays separate from the overall score', () => {
    const s = summarize([r(5, { effort: 5 }), r(4, { effort: 4 }), r(4, { effort: 5 })]);
    expect(s.count).toBe(3);
    expect(s.averages.effort).toBe(4.7);
    expect(s.averages.overall).toBe(4.3);
    expect(s.averages.clarity).toBe(4.3);
  });

  test('a heavy course and a light course of equal quality get the same overall score', () => {
    expect(summarize([r(4, { effort: 5 })]).averages.overall).toBe(summarize([r(4, { effort: 1 })]).averages.overall);
  });

  test('averages each criterion over the reviews that gave it', () => {
    const old = { ratings: { clarity: null, usefulness: 2, fairness: 2, engagement: null, effort: 3, overall: 2 }, semester: 'Fall 2024' };
    const s = summarize([r(4), old]);
    expect(s.averages.clarity).toBe(4);
    expect(s.averages.usefulness).toBe(3);
    expect(s.averages.overall).toBe(3);
  });

  test('builds a 1-5 distribution of review scores and % who said they would recommend', () => {
    const s = summarize([r(1), r(3, {}, true), r(4), r(5), r(5, {}, false)]);
    expect(s.distribution).toEqual([1, 0, 1, 1, 2]);
    expect(s.recommendPct).toBe(60);
  });

  test('counts distinct semesters', () => {
    const s = summarize([r(4), { ...r(4), semester: 'Spring 2026' }, r(5)]);
    expect(s.semesters).toBe(2);
  });
});

describe('convertLegacy (rating migration)', () => {
  test('keeps usefulness and fairness, merges difficulty and workload into effort, leaves new criteria empty', () => {
    expect(convertLegacy({ difficulty: 4, workload: 5, usefulness: 5, fairness: 3, overall: 4 })).toEqual({
      ratings: { clarity: null, usefulness: 5, fairness: 3, engagement: null, effort: 5, overall: 4 },
      recommend: true,
    });
    expect(convertLegacy({ difficulty: 2, workload: 2, usefulness: 2, fairness: 3, overall: 2 }).recommend).toBe(false);
  });
});

describe('countCombos (FR-07)', () => {
  test('counts each recommended course once per review and sorts by count', () => {
    const reviews = [
      { recommendations: { takeBefore: ['a', 'b'], takeTogether: [], avoidTogether: ['c'] } },
      { recommendations: { takeBefore: ['a', 'a'], takeTogether: ['d'], avoidTogether: [] } },
      { recommendations: {} },
    ];
    const out = countCombos(reviews);
    expect(out.takeBefore).toEqual([
      { courseId: 'a', count: 2 },
      { courseId: 'b', count: 1 },
    ]);
    expect(out.takeTogether).toEqual([{ courseId: 'd', count: 1 }]);
    expect(out.avoidTogether).toEqual([{ courseId: 'c', count: 1 }]);
  });
});
