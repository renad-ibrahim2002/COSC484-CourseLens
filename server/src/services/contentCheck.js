/**
 * Automatic checks run on every review, mid-semester comment and resource title/description.
 * A match does not reject the post: it is "held" until a moderator or admin approves it, and the
 * author sees that it is waiting and why. False positives therefore cost a short wait, not a lost review.
 *
 * Categories (codes are stored on the post and shown to moderators):
 *   profanity      swearing in English or Arabic, including disguised spellings (f*ck, sh1t, f.u.c.k)
 *   offensive      insults and personal attacks (idiot, moron, "he is useless"...)
 *   names_person   a person named: titles + name (Dr Ahmed, Prof. Smith, Ms Sara, د. أحمد), "TA Ali",
 *                  or a common first name on its own
 *   contact_info   email addresses, phone numbers, links and @handles
 *   shouting       a review written mostly in capital letters
 */

/* ---------- Word lists ---------- */

// Whole-word English profanity. Variants (plurals, -ing, -ed...) are matched through SUFFIXES.
// prettier-ignore
const PROFANITY = [
  'fuck', 'fck', 'fuk', 'fuq', 'fucker', 'motherfucker', 'wtf', 'stfu', 'gtfo', 'fml', 'shit', 'sht', 'bullshit',
  'shitty', 'crap', 'crappy', 'damn', 'dammit', 'goddamn', 'bitch', 'bastard', 'asshole', 'ass', 'arse', 'arsehole',
  'dick', 'dickhead', 'cock', 'cunt', 'twat', 'piss', 'pissed', 'prick', 'slut', 'whore', 'wanker', 'douche',
  'douchebag', 'jackass', 'retard', 'retarded', 'bloody', 'bollocks', 'sucks', 'sucked',
];
// Matched only as part of a larger word (e.g. "fucking", "bullshitting", "shithole").
const PROFANITY_STEMS = ['fuck', 'shit', 'bitch', 'asshole', 'motherf'];
const SUFFIXES = ['', 's', 'es', 'ed', 'er', 'ers', 'ing', 'in', 'y', 'ty'];

// Insults aimed at people. "useless" or "boring" alone are fair criticism of a course, so they are not here.
// prettier-ignore
const INSULTS = [
  'idiot', 'idiotic', 'stupid', 'moron', 'moronic', 'dumb', 'dumbass', 'imbecile', 'loser', 'clown', 'pathetic',
  'incompetent', 'lazy', 'arrogant', 'disgusting', 'trash', 'garbage', 'scum', 'joke',
];
// Insult words that only count when aimed at a person ("he is lazy", "the professor is a joke").
const PERSON_ONLY_INSULTS = new Set(['lazy', 'arrogant', 'joke', 'trash', 'garbage', 'incompetent', 'disgusting', 'pathetic']);
const PERSON_WORDS =
  '(?:he|she|him|her|they|them|instructor|lecturer|professor|prof|doctor|dr|teacher|tutor|ta|sir|miss|ustad|ustadh|ustaz)';
const HATE_PHRASES = [/\bhate (?:him|her|them|this (?:guy|man|woman|lady))\b/i, /\bshut up\b/i, /\bgo to hell\b/i];

// Arabic profanity and insults (whole words, after removing the "ال" prefix and diacritics).
// prettier-ignore
const ARABIC_BAD = [
  'كس', 'كسمك', 'كسختك', 'زب', 'زبي', 'طيز', 'شرموط', 'شرموطة', 'قحبة', 'قحبه', 'منيوك', 'منيوكة', 'نيك', 'خرا', 'خره',
  'خرة', 'زق', 'تبن', 'حمار', 'حمارة', 'كلب', 'كلبة', 'حيوان', 'غبي', 'غبية', 'اغبياء', 'تافه', 'تافهة', 'حقير',
  'حقيرة', 'وسخ', 'وسخة', 'زبالة', 'زباله', 'لعنة', 'يلعن', 'ملعون', 'انقلع', 'اهبل', 'هبلة', 'سخيف', 'سخيفة', 'معفن',
  'معفنة', 'خايس', 'خايسة', 'جحش',
];
// Arabic written in Latin letters (Arabizi), common in Bahrain.
// prettier-ignore
const ARABIZI_BAD = new Set([
  'kus', 'kesmak', 'kosomak', 'zib', 'teez', '6ee6', 'sharmoota', 'sharmoot', '7mar', 'hmar', 'himar', 'kalb', 'chalb',
  'ghabi', 'ghabee', 'tafeh', 'haqeer', '7aqeer', 'zbala', 'zbale', 'yil3an', 'yel3an', 'mal3oon', 'manyook', 'khara',
  'zg',
]);

// Titles that introduce a person's name.
// Clear titles: the next word counts as a name if it is capitalised or a known first name.
const EN_TITLES = ['dr', 'doctor', 'prof', 'professor', 'mr', 'mrs', 'ms', 'mister', 'ustad', 'ustadh', 'ustaz', 'ustadha'];
// Titles that are also everyday words ("miss a class", "eng requirements"): the name must be capitalised
// (or, for "eng", a known first name).
const LOOSE_TITLES = ['miss', 'sir', 'madam', 'maam', 'instructor', 'lecturer', 'teacher', 'tutor', 'ta', 'eng', 'sheikh'];
// prettier-ignore
const AR_TITLES = [
  'د', 'دكتور', 'دكتورة', 'الدكتور', 'الدكتورة', 'دكتوره', 'الدكتوره', 'أستاذ', 'استاذ', 'الأستاذ', 'الاستاذ', 'أستاذة',
  'استاذة', 'الأستاذة', 'الاستاذة', 'أ', 'م', 'المهندس', 'المهندسة', 'مهندس', 'مهندسة', 'المدرس', 'المدرسة', 'المحاضر',
  'المحاضرة',
];

// Common first names in Bahrain and the region, in their usual English spellings, plus frequent
// English names that are not also everyday words. A capitalised match is treated as naming a person.
// prettier-ignore
const FIRST_NAMES = [
  'mohammed', 'muhammad', 'mohammad', 'mohamed', 'ahmed', 'ahmad', 'ali', 'hassan', 'hasan', 'hussain', 'hussein',
  'husain', 'abdulla', 'abdullah', 'abdulrahman', 'abdulaziz', 'khalid', 'khaled', 'khalifa', 'salman', 'sultan',
  'yousif', 'yousef', 'yusuf', 'youssef', 'ibrahim', 'ebrahim', 'isa', 'eisa', 'jassim', 'jasim', 'jaber', 'hamad',
  'hamed', 'mahmood', 'mahmoud', 'mustafa', 'mostafa', 'omar', 'umar', 'osama', 'usama', 'faisal', 'fahad', 'fahd',
  'nasser', 'naser', 'saeed', 'saleh', 'salih', 'majid', 'majed', 'rashid', 'rashed', 'waleed', 'walid', 'adel', 'adil',
  'tariq', 'tareq', 'talal', 'nawaf', 'turki', 'bader', 'badr', 'mansoor', 'mansour', 'anwar', 'jamal', 'kamal', 'hani',
  'sami', 'samir', 'ammar', 'yasser', 'yaser', 'zaid', 'zayed', 'ziyad', 'ziad', 'hamza', 'bilal', 'ayman', 'qassim',
  'qasim', 'redha', 'ridha', 'fatima', 'fatema', 'fatimah', 'maryam', 'mariam', 'zainab', 'zahra', 'aisha', 'ayesha',
  'khadija', 'khadijah', 'noor', 'nour', 'sara', 'sarah', 'layla', 'laila', 'leila', 'huda', 'hoda', 'amal', 'amina',
  'aminah', 'eman', 'iman', 'hessa', 'hissa', 'shaikha', 'sheikha', 'latifa', 'lulwa', 'dana', 'reem', 'rim', 'hala',
  'rana', 'lina', 'dina', 'nada', 'noora', 'nora', 'asma', 'asmaa', 'ghada', 'mona', 'muna', 'salma', 'samira',
  'yasmin', 'yasmeen', 'zahraa', 'batool', 'kawthar', 'renad', 'rawan', 'shahad', 'jana', 'jumana', 'haya', 'maha',
  'manal', 'wafa', 'suad', 'najla', 'nadia', 'nadya', 'ruqaya', 'john', 'james', 'david', 'michael', 'robert',
  'richard', 'thomas', 'daniel', 'matthew', 'andrew', 'steven', 'stephen', 'kevin', 'brian', 'jason', 'ryan', 'eric',
  'peter', 'paul', 'george', 'edward', 'charles', 'christopher', 'anthony', 'jennifer', 'jessica', 'elizabeth', 'emily',
  'rachel', 'rebecca', 'laura', 'linda', 'susan', 'karen', 'nancy', 'sandra', 'priya', 'rahul', 'arjun', 'anil',
  'sunil', 'raj', 'ravi', 'vijay', 'deepak', 'anita', 'sunita', 'kavita',
];
const FIRST_NAME_SET = new Set(FIRST_NAMES);

// Words that may follow a title without being a name ("the professor is", "dr said").
const NOT_NAMES = new Set([
  'is',
  'was',
  'are',
  'were',
  'will',
  'would',
  'has',
  'had',
  'does',
  'did',
  'said',
  'says',
  'and',
  'or',
  'but',
  'the',
  'a',
  'an',
  'who',
  'that',
  'this',
  'there',
  'here',
  'gives',
  'gave',
  'explains',
  'explained',
  'teaches',
  'taught',
  'marks',
  'grades',
  'graded',
  'in',
  'on',
  'for',
  'of',
  'to',
  'at',
  'from',
  'with',
  'office',
  'hours',
  'notes',
  'slides',
  'level',
  // Software and products: "MS Excel", "MS Teams"
  'excel',
  'word',
  'teams',
  'access',
  'project',
  'powerpoint',
  'outlook',
  'sql',
  'visio',
  'windows',
  'azure',
  'forms',
  'paint',
]);
// A capitalised first name followed by one of these is a place, not a person: "Isa Town", "Hamad Town", "Khalifa Avenue".
// prettier-ignore
const PLACE_WORDS = new Set([
  'town', 'city', 'road', 'avenue', 'street', 'highway', 'hospital', 'university', 'campus', 'mosque', 'bay', 'center',
  'centre', 'mall', 'complex', 'causeway', 'bridge', 'port', 'stadium', 'park', 'library', 'building', 'hall',
]);
// prettier-ignore
const AR_NOT_NAMES = new Set([
  'كان', 'كانت', 'هو', 'هي', 'في', 'على', 'عن', 'من', 'جدا', 'يشرح', 'تشرح', 'ما', 'لا', 'يعطي', 'تعطي', 'ممتاز',
  'ممتازة', 'يدرس', 'تدرس', 'اللي', 'الي', 'عنده', 'عندها', 'متعاون', 'متعاونة', 'شرحه', 'شرحها',
]);

/* ---------- Normalisation ---------- */

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'l' };

/** Spellings to test for one word: lower-cased, separators removed (f.u.c.k), letter swaps undone (sh1t), stretched letters squeezed (fuuuck). */
function wordVariants(raw) {
  const lower = raw.toLowerCase();
  const joined = lower.replace(/[.\-_]/g, '');
  const leet = joined.replace(/[0134578@$!|]/g, (c) => LEET[c] || c);
  const squeezed = leet.replace(/([a-z])\1{2,}/g, '$1');
  return [...new Set([lower, joined, leet, squeezed, squeezed.replace(/([a-z])\1/g, '$1')])];
}

/** The word as the author wrote it, without surrounding punctuation. */
const cleanWord = (raw) => raw.replace(/^[^\p{L}\p{N}@$*]+|[^\p{L}\p{N}*$]+$/gu, '');

/** Arabic: remove diacritics and tatweel, unify alef/ya/ta marbuta forms. */
function normaliseArabic(text) {
  return text
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي');
}
const stripAl = (w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w);
const stripWa = (w) => (w.length > 3 && (w.startsWith('و') || w.startsWith('ف')) ? w.slice(1) : w);

/* ---------- Detectors ---------- */

const PROFANE_FORMS = new Set(PROFANITY.flatMap((w) => SUFFIXES.map((s) => w + s)));
const NORMALISED_ARABIC_BAD = new Set(ARABIC_BAD.map(normaliseArabic));

function isProfaneLatin(raw) {
  for (const variant of wordVariants(raw)) {
    const word = variant.replace(/[^a-z*]/g, '');
    if (!word) continue;
    if (PROFANE_FORMS.has(word) || ARABIZI_BAD.has(variant.replace(/[^a-z0-9]/g, ''))) return true;
    if (PROFANITY_STEMS.some((stem) => word.includes(stem))) return true;
    if (word.includes('*') && word.replace(/\*/g, '').length >= 1) {
      // Masked words: f*ck, f**king, sh*t, b*tch
      const re = new RegExp(`^${word.replace(/\*+/g, '[a-z]{1,3}')}$`);
      if ([...PROFANE_FORMS].some((p) => p.length >= 4 && re.test(p))) return true;
    }
  }
  return false;
}

function findProfanity(text) {
  const hits = new Set();
  for (const raw of text.split(/\s+/)) {
    const word = cleanWord(raw);
    if (word && /[a-z0-9@$*]/i.test(word) && isProfaneLatin(word)) hits.add(word);
  }
  // Letters split by spaces: "f u c k"
  for (const m of text.matchAll(/(?:^|\s)((?:[a-z0-9@$*!]\s){2,}[a-z0-9@$*!])(?=\s|$|[.,!?])/gi)) {
    if (isProfaneLatin(m[1].replace(/\s/g, ''))) hits.add(m[1]);
  }
  for (const raw of text.split(/\s+/)) {
    const w = normaliseArabic(raw).replace(/[^\u0621-\u064A]/g, '');
    if (w && [w, stripAl(w), stripWa(w), stripAl(stripWa(w))].some((v) => NORMALISED_ARABIC_BAD.has(v))) hits.add(cleanWord(raw));
  }
  return [...hits];
}

function findInsults(text) {
  const hits = new Set();
  const lower = text.toLowerCase();
  for (const word of INSULTS) {
    const re = new RegExp(`\\b${word}s?\\b`, 'i');
    if (!re.test(lower)) continue;
    if (PERSON_ONLY_INSULTS.has(word)) {
      // Only when aimed at a person: "he is lazy", "the professor is a joke", "lazy instructor".
      const near = new RegExp(`\\b${PERSON_WORDS}\\b(?:\\W+\\w+){0,3}?\\W+${word}|\\b${word}\\W+(?:\\w+\\W+){0,2}?${PERSON_WORDS}\\b`, 'i');
      if (near.test(lower)) hits.add(word);
    } else {
      hits.add(word);
    }
  }
  for (const re of HATE_PHRASES) {
    const m = lower.match(re);
    if (m) hits.add(m[0]);
  }
  return [...hits];
}

function findNames(text) {
  const hits = new Set();
  const nameAfter = (titles) => new RegExp(`\\b(${titles.join('|')})\\.?\\s+(\\[[^\\]]+\\]|[A-Za-z][A-Za-z'’-]+)`, 'gi');
  // Titles followed by a name: "Dr Ahmed", "Prof. smith", "Ms. [name]", "TA Ali".
  for (const m of text.matchAll(nameAfter(EN_TITLES))) {
    const [whole, , name] = m;
    const bare = name.toLowerCase();
    if (NOT_NAMES.has(bare)) continue;
    if (/^[A-Z[]/.test(name) || FIRST_NAME_SET.has(bare)) hits.add(whole.trim());
  }
  for (const m of text.matchAll(nameAfter(LOOSE_TITLES))) {
    const [whole, title, name] = m;
    const bare = name.toLowerCase();
    if (NOT_NAMES.has(bare)) continue;
    if (title.toLowerCase() === 'eng' ? FIRST_NAME_SET.has(bare) : /^[A-Z[]/.test(name)) hits.add(whole.trim());
  }
  // A specific person's section: "avoid his section".
  for (const m of text.matchAll(/\b(?:his|her) (?:section|class|lectures?|tutorials?)\b/gi)) hits.add(m[0]);
  // Common first names, capitalised, anywhere ("Ahmed explains well", "ask Fatima"), unless part of a place name.
  for (const m of text.matchAll(/\b([A-Z][a-z]+)\b(?=(?:\s+([A-Za-z]+))?)/g)) {
    if (FIRST_NAME_SET.has(m[1].toLowerCase()) && !PLACE_WORDS.has((m[2] || '').toLowerCase())) hits.add(m[1]);
  }
  // Arabic titles followed by a name: "د. أحمد", "الدكتور محمد", "الأستاذة سارة".
  const words = normaliseArabic(text).split(/\s+/);
  const arTitles = new Set(AR_TITLES.map(normaliseArabic));
  for (let i = 0; i < words.length - 1; i += 1) {
    const title = words[i].replace(/[.\u060C:]/g, '');
    const next = words[i + 1].replace(/[^\u0621-\u064A]/g, '');
    if (arTitles.has(title) && next.length >= 2 && !AR_NOT_NAMES.has(next)) hits.add(`${words[i]} ${words[i + 1]}`);
  }
  return [...hits];
}

function findContactInfo(text) {
  const hits = new Set();
  const patterns = [
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, // email
    /\bhttps?:\/\/\S+/gi, // link
    /\bwww\.\S+/gi,
    /\b[a-z0-9-]+\.(?:com|net|org|bh|io|me|ly|gg)(?:\/\S*)?\b/gi,
    /(?:\+|00)\s?\d[\d\s-]{6,}\d/g, // international phone
    /\b(?:3|6|1|7)\d{3}[\s-]?\d{4}\b/g, // Bahrain 8-digit numbers
    /(?:^|\s)@[A-Za-z0-9_.]{3,}/g, // @handle
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) hits.add(m[0].trim());
  return [...hits];
}

function isShouting(text) {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 25) return false;
  const upper = letters.replace(/[^A-Z]/g, '').length;
  return upper / letters.length >= 0.7;
}

/* ---------- Public API ---------- */

const LABELS = {
  profanity: 'profanity',
  offensive: 'insulting language',
  names_person: "a person's name",
  contact_info: 'contact details or a link',
  shouting: 'writing in all capitals',
};

/**
 * Returns { flagged, reason, flags: [{ type, matches }], message }.
 * reason is the most serious category (used for the moderation report); message is shown to the author.
 */
function checkText(text = '') {
  const t = String(text || '');
  const found = [
    ['profanity', findProfanity(t)],
    ['offensive', findInsults(t)],
    ['names_person', findNames(t)],
    ['contact_info', findContactInfo(t)],
    ['shouting', isShouting(t) ? ['ALL CAPS'] : []],
  ]
    .filter(([, matches]) => matches.length)
    // Drop matches already inside a longer one ("Ahmed" within "Prof Ahmed").
    .map(([type, matches]) => ({ type, matches: matches.filter((m) => !matches.some((o) => o !== m && o.includes(m))).slice(0, 5) }));
  if (!found.length) return { flagged: false, flags: [], reason: null, message: '' };
  const list = found.map((f) => LABELS[f.type]);
  const what = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
  return {
    flagged: true,
    reason: found[0].type,
    flags: found,
    message: `Waiting for moderator approval: our automatic check found what may be ${what}. It stays private until a moderator approves it. You can edit it to remove that wording.`,
  };
}

module.exports = { checkText, LABELS };
