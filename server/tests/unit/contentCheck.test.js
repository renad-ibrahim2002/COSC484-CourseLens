const { checkText } = require('../../src/services/contentCheck');

const kinds = (text) => checkText(text).flags.map((f) => f.type);

describe('automatic content check', () => {
  test.each([
    ['Dr. Smith marks harshly.', 'names_person'],
    ['prof ahmed is great', 'names_person'],
    ['Avoid his section if you can.', 'names_person'],
    ['Professor [name] never replies', 'names_person'],
    ['TA Ali grades fast', 'names_person'],
    ['Ask Fatima for the notes', 'names_person'],
    ['الدكتور أحمد يشرح بسرعة', 'names_person'],
    ['د. محمد ممتاز', 'names_person'],
    ['This course is f*cking hard', 'profanity'],
    ['sh1t workload', 'profanity'],
    ['f.u.c.k this lab', 'profanity'],
    ['what the fuuuck', 'profanity'],
    ['this course sucks', 'profanity'],
    ['المادة زق', 'profanity'],
    ['Whoever designed this is an idiot', 'offensive'],
    ['the professor is lazy', 'offensive'],
    ['he is a joke', 'offensive'],
    ['Email me at a.b@gmail.com', 'contact_info'],
    ['call 3912 3456', 'contact_info'],
    ['see www.example.com', 'contact_info'],
    ['follow @courselens_bh', 'contact_info'],
    ['THIS COURSE IS THE WORST I HAVE EVER TAKEN IN MY LIFE', 'shouting'],
  ])('holds %s (%s)', (text, kind) => {
    const r = checkText(text);
    expect(r.flagged).toBe(true);
    expect(kinds(text)).toContain(kind);
    expect(r.message).toMatch(/^Waiting for moderator approval/);
  });

  test.each([
    'The group project is the whole course; start the backend early.',
    'Weekly labs map onto the project. Doctoral-level difficulty, honestly.',
    'Do not miss a class, the pace is fast.',
    'We used MS Excel and MS Teams a lot.',
    'The lab is in Isa Town campus.',
    'Class assessment was fair; pass rate high.',
    'The teacher explains well and the TA is helpful.',
    'The instructor is great at explaining.',
    'I scored 85 in MATH 203 and 91 in COSC 125.',
    'Useless course content, boring slides.',
    'الدكتور يشرح بشكل ممتاز',
    'المادة سهلة والاختبارات عادلة',
    'Scunthorpe example classic',
    '',
  ])('passes normal course feedback: %s', (text) => {
    expect(checkText(text).flagged).toBe(false);
  });

  test('reports every category found, most serious first, with what matched', () => {
    const r = checkText('Dr Smith is an idiot, the exam was bullshit.');
    expect(r.reason).toBe('profanity');
    expect(r.flags).toEqual([
      { type: 'profanity', matches: ['bullshit'] },
      { type: 'offensive', matches: ['idiot'] },
      { type: 'names_person', matches: ['Dr Smith'] },
    ]);
    expect(r.message).toMatch(/profanity, insulting language and a person's name/);
  });
});
