import { describe, expect, it } from 'vitest';
import { FIRST_ANSWERS } from '../../src/help/first-answers.js';
import {
  findAnswer,
  keywords,
  type Known,
  pleasantry,
  wantsAPerson,
} from '../../src/help/match.js';

const known: Known[] = FIRST_ANSWERS.map(({ question, wordings }, index) => ({
  id: index,
  phrasings: [question, ...wordings],
}));

/** What the bot answers, what it would suggest, or null for neither. */
function answerTo(question: string) {
  const match = findAnswer(question, known);
  if (match.kind === 'none') return null;
  return match.kind === 'answer'
    ? FIRST_ANSWERS[match.id]!.question
    : match.ids.map((id) => FIRST_ANSWERS[id]!.question);
}

describe('the bot finding an answer', () => {
  it.each([
    ['how to borrow books?', 'How do I borrow a book?'],
    ['How can I borrow a book from here', 'How do I borrow a book?'],
    ['how do i give the book back', 'How do I return a book?'],
    ['how to retrun a book', 'How do I return a book?'],
    ['can i get an extension please', 'Can I keep a book for longer?'],
    ['I need more time with my book', 'Can I keep a book for longer?'],
    ['how many days can i keep it', 'How long can I keep a book?'],
    ['i have lost my book!!', 'What if I lose or damage a book?'],
    ['forgot pasword', 'I forgot my password'],
    ['can’t log in', 'I forgot my password'],
    ['is it free of cost?', 'Does it cost anything?'],
    ['how do i donate my books', 'How do I lend a book of my own?'],
    ['how to delete my account', 'How do I leave the club?'],
    ['how can i become trusted', 'What is my standing, or trust level?'],
    ['the book is already on loan', 'The book I want is on loan. What can I do?'],
    ['cancel my request', 'Can I cancel a request?'],
    ['how do i change my city', 'How do I see books in another city?'],
  ])('answers “%s”', (question, answer) => {
    expect(answerTo(question)).toBe(answer);
  });

  it.each([
    'Do you have a reading group for children on Sundays?',
    'What is the capital of France?',
    'The owner was rude to me when we met',
    'Where is my book?',
    'When will I get my book?',
    'Can I lend my book to a friend?',
    'Do you have Harry Potter?',
    'میری کتاب کہاں ہے',
    '???',
  ])('does not make up an answer to “%s”', (question) => {
    // It may ask whether they meant something it knows, but must not answer.
    expect(typeof answerTo(question)).not.toBe('string');
  });

  it('knows a question it has been taught, in any language', () => {
    const asked = 'kitab kab wapis karni hai';
    expect(answerTo(asked)).toBeNull();
    const taught = known.map((one) =>
      one.id === 3 ? { ...one, phrasings: [...one.phrasings, asked] } : one,
    );
    expect(findAnswer('Kitab kab wapis karni hai?', taught)).toEqual({
      kind: 'answer',
      id: 3,
    });
    expect(findAnswer('kitab wapis kab karni', taught)).toEqual({
      kind: 'answer',
      id: 3,
    });
  });

  it('has nothing to say while there are no answers', () => {
    expect(findAnswer('How do I borrow a book?', [])).toEqual({ kind: 'none' });
  });

  it('sees through different ways of saying the same thing', () => {
    expect(keywords('Can I give it back?')).toEqual(keywords('returning it'));
  });

  it('tells politeness from a question', () => {
    expect(pleasantry('Assalam o Alaikum!')).toBe('hello');
    expect(pleasantry('ok thank you so much')).toBe('thanks');
    expect(pleasantry('Hi, how do I borrow a book?')).toBeNull();
    expect(pleasantry('thanks but it is still late')).toBeNull();
  });

  it('knows when someone would rather talk to a person', () => {
    expect(wantsAPerson('I want to talk to a librarian')).toBe(true);
    expect(wantsAPerson('How long until a librarian answers?')).toBe(false);
  });
});
