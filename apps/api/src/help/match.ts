/*
 * How the bot finds an answer. It compares words, so it costs nothing to run,
 * sends nobody's question to another company, and can only ever say what a
 * librarian has written. It gets better as more ways of asking are kept with
 * each answer. See AnswersService.learn.
 */

/** An answer, and every way of asking for it that the bot knows. */
export interface Known {
  id: number;
  phrasings: string[];
}

export type Match =
  | { kind: 'answer'; id: number }
  /** Close, but not close enough to answer without asking. Best first. */
  | { kind: 'suggestions'; ids: number[] }
  | { kind: 'none' };

/** From here the bot answers. From the lower one it asks which was meant. */
const SURE = 0.62;
const POSSIBLE = 0.3;
/** How far ahead of the next answer the best one has to be. */
const CLEAR_LEAD = 0.06;
const MOST_SUGGESTIONS = 3;

/**
 * Words that say nothing about which question it is. "Book" is one: this is a
 * library, so it is in nearly all of them.
 */
const SMALL_WORDS = new Set(
  `a about actually all already also am an and any anyone are as ask at be been book books but by can cannot cant
  could did do does doesnt doing dont else for from get getting go going got had has
  have hello help here hey hi how i if im in is it its ive just kindly know let like
  me more my need now of off ok okay on one or our please question should so some someone tell
  thank thanks that the their them then there they thing this to until up us
  want wanted was we were what where which who why will with would you your
  sir madam dear salam assalam alaikum`
    .split(/\s+/)
    .filter(Boolean),
);

/** Ways of saying the same thing. Each line becomes its first word. */
const SAME: string[][] = [
  ['extend', 'more time', 'more days', 'more weeks', 'another week', 'longer', 'renew', 'renewal', 'extension', 'extra time', 'extra days', 'due date'],
  ['unavailable', 'on loan', 'not available', 'already taken'],
  ['borrow', 'loan', 'check out', 'checkout', 'issue'],
  ['lend', 'donate', 'offer', 'contribute', 'share'],
  ['lose', 'lost', 'losing', 'missing', 'misplaced', 'stolen'],
  ['damage', 'torn', 'tear', 'broken', 'ripped', 'spoiled', 'stained'],
  ['late', 'overdue', 'delay', 'delayed'],
  ['fee', 'fees', 'cost', 'price', 'pay', 'payment', 'charge', 'charges', 'money', 'free', 'fine', 'fines', 'penalty'],
  ['password', 'passcode', 'log in', 'login', 'sign in', 'signin'],
  ['join', 'sign up', 'signup', 'register', 'membership', 'member', 'create account'],
  ['collect', 'pick up', 'pickup', 'receive', 'delivery', 'deliver', 'delivered'],
  ['owner', 'lender'],
  ['cancel', 'withdraw', 'undo'],
  ['trust', 'trusted', 'standing', 'points'],
  ['notify', 'notification', 'alert', 'told', 'inform'],
  ['wait', 'waiting', 'pending', 'queue', 'line'],
  ['photo', 'picture', 'image'],
  ['leave', 'delete account', 'remove account', 'close account'],
  ['city', 'town', 'area', 'location'],
];

/** "give it back" and "bring the book back" are "return". */
const GIVE_BACK =
  / (?:give|giving|gave|given|bring|bringing|brought|send|hand|take|taking)(?: \S+){0,3} back /g;

/** Lower case, no accents, no punctuation: "Can't I?" is "cant i". */
export const plain = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** "returning", "returned" and "returns" are all "return", near enough. */
function stem(word: string): string {
  if (word.length <= 3) return word;
  const cut = word
    .replace(/ies$/, 'y')
    .replace(/(?:ing|ed|es|s)$/, '')
    .replace(/([b-df-hj-np-tv-z])\1$/, '$1')
    .replace(/e$/, '');
  return cut.length >= 3 ? cut : word;
}

const PHRASES = SAME.flatMap(([first, ...others]) =>
  others
    .filter((other) => other.includes(' '))
    .map((phrase) => [` ${phrase} `, ` ${first} `] as const),
);
const WORDS = new Map(
  SAME.flatMap(([first, ...others]) =>
    [first!, ...others]
      .filter((other) => !other.includes(' '))
      .map((word) => [stem(word), stem(first!)] as const),
  ),
);

/** The words of a question that say what it is about, each once. */
export function keywords(text: string): string[] {
  let line = ` ${plain(text)} `.replace(GIVE_BACK, ' return ');
  for (const [phrase, word] of PHRASES) line = line.replaceAll(phrase, word);
  const words = line.split(' ').filter((word) => word && !SMALL_WORDS.has(word));
  const about = new Set(
    words.map(stem).map((word) => WORDS.get(word) ?? word),
  );
  // "When?" tells two questions apart, but is not one by itself.
  return about.size === 1 && about.has('when') ? [] : [...about];
}

/** Whether two words are the same but for a slip of the finger. */
function nearly(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  const allowed = shorter >= 8 ? 2 : shorter >= 5 ? 1 : 0;
  if (Math.abs(a.length - b.length) > allowed) return false;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        next[j - 1]! + 1,
        row[j]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      // Two letters the wrong way round are one slip, not two.
      if (a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        next[j] = Math.min(next[j]!, before[j - 2]! + 1);
      }
    }
    before = row;
    row = next;
  }
  return row[b.length]! <= allowed;
}

/** Finds what a reader is asking about, among the answers there are. */
export function findAnswer(question: string, known: Known[]): Match {
  const said = plain(question);
  const same =
    said &&
    known.find(({ phrasings }) =>
      phrasings.some((phrase) => plain(phrase) === said),
    );
  if (same) return { kind: 'answer', id: same.id };

  const answers = known.map(({ id, phrasings }) => ({
    id,
    phrasings: phrasings.map(keywords).filter((words) => words.length > 0),
  }));
  // A word that only one answer uses says more than one that most of them do.
  const usedBy = new Map<string, number>();
  for (const { phrasings } of answers) {
    for (const word of new Set(phrasings.flat())) {
      usedBy.set(word, (usedBy.get(word) ?? 0) + 1);
    }
  }
  const weigh = (word: string) =>
    Math.log(1 + (answers.length + 1) / ((usedBy.get(word) ?? 0) + 0.5));
  const total = (words: string[]) =>
    words.reduce((sum, word) => sum + weigh(word), 0);

  // A word that no answer uses may be one that is spelled wrong.
  const vocabulary = [...usedBy.keys()];
  const asked = keywords(question).map((word) =>
    usedBy.has(word)
      ? word
      : (vocabulary.find((other) => nearly(word, other)) ?? word),
  );
  if (asked.length === 0) return { kind: 'none' };

  // How much of the question is in the phrasing, and the other way round.
  const alike = (words: string[]) =>
    (2 * total(words.filter((word) => asked.includes(word)))) /
    (total(asked) + total(words));

  const ranked = answers
    .map(({ id, phrasings }) => ({
      id,
      score: Math.max(0, ...phrasings.map(alike)),
    }))
    .filter(({ score }) => score >= POSSIBLE)
    .sort((a, b) => b.score - a.score);
  const [best, next] = ranked;
  if (!best) return { kind: 'none' };
  if (best.score >= SURE && best.score - (next?.score ?? 0) >= CLEAR_LEAD) {
    return { kind: 'answer', id: best.id };
  }
  return {
    kind: 'suggestions',
    ids: ranked.slice(0, MOST_SUGGESTIONS).map(({ id }) => id),
  };
}

const HELLO =
  /^(hi+|hello|hey|salam|salaam|aoa|assalam ?u? ?o? ?alaikum|asalam ?o? ?alaikum|good (morning|afternoon|evening))( there| all| everyone| sir| madam)?$/;
const THANKS =
  /^(ok |okay |great |perfect |got it |alright )*(thanks?|thank you|thx|shukriya|jazakallah|jazak allah|got it|okay|ok|great|perfect|alright)( you)?( a lot| so much| very much| khair)?$/;

/** Politeness, which needs an answer from nobody in particular. */
export function pleasantry(text: string): 'hello' | 'thanks' | null {
  const said = plain(text);
  if (HELLO.test(said)) return 'hello';
  return THANKS.test(said) ? 'thanks' : null;
}

const A_PERSON =
  /\b(talk|speak|chat|contact|message|connect|reach|ask)\b.*\b(librarians?|human|person|admin|staff|someone real)\b/;

/** They would rather not talk to a bot. */
export const wantsAPerson = (text: string): boolean =>
  A_PERSON.test(plain(text));
