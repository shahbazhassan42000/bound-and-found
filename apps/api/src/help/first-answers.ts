/**
 * What the bot knows on its first day. `npm run db:migrate` puts these in when
 * there are no answers yet. After that librarians look after them, on the site.
 */
export const FIRST_ANSWERS: {
  question: string;
  answer: string;
  /** Other ways readers might ask. They are never shown to them. */
  wordings: string[];
}[] = [
  {
    question: 'How do I borrow a book?',
    answer:
      'Open Books, choose one that is available, and ask for it. A librarian answers, and we email you. If they lend it to you, My requests shows the date it is due and how to reach its owner, so you can arrange to collect it.',
    wordings: [
      'How can I request a book?',
      'How does borrowing work?',
      'Steps to borrow a book',
      'How does this library work?',
    ],
  },
  {
    question: 'How do I return a book?',
    answer:
      'Give it back to its owner, then open My requests, press “I’ve given it back” and pick the day. A librarian checks with the owner and closes the loan. Until they do, the book still shows as yours.',
    wordings: [
      'Where do I return the book?',
      'I have returned the book, what now?',
      'I finished reading, how do I give it back?',
      'Who do I give the book back to?',
      'How do I mark a book as returned?',
    ],
  },
  {
    question: 'Can I keep a book for longer?',
    answer:
      'Yes, if a librarian agrees. Open My requests and ask for more time, before the due date if you can. They may agree, choose another date, or say no if someone else is waiting for it.',
    wordings: [
      'How do I extend my due date?',
      'I need more time to finish the book',
      'Can I renew my loan?',
      'How do I ask for more days?',
      'I have not finished the book yet',
    ],
  },
  {
    question: 'How long can I keep a book?',
    answer:
      'Until the date on your slip, under My requests. Thirty days is usual, but each owner chooses how long their book can be out. A book’s page says how long it is.',
    wordings: [
      'How many days can I borrow a book for?',
      'What is the borrowing period?',
      'When do I have to return the book?',
      'When is my book due?',
      'How many days do I have?',
      'Where can I see the due date?',
    ],
  },
  {
    question: 'What happens if I return a book late?',
    answer:
      'We email you the day after it was due, then once a week. Coming back late counts against your standing on your member card, which librarians see when you ask for your next book. If you need longer, ask for more time first.',
    wordings: [
      'Is there a penalty for being late?',
      'My book is overdue',
      'Is there a late fee?',
      'What if I am late?',
    ],
  },
  {
    question: 'What if I lose or damage a book?',
    answer:
      'Tell a librarian straight away. You can do that here. They will help you put it right with the owner, for example by repairing or replacing it, and note that on your card once you have.',
    wordings: [
      'I lost the book',
      'The book got damaged',
      'A page is torn, what do I do?',
      'I spilled water on the book',
      'Do I have to replace a lost book?',
    ],
  },
  {
    question: 'How do I collect a book once it is lent to me?',
    answer:
      'From its owner. When a librarian lends you a book, My requests shows how to reach the owner. Write to them and agree on when and where to meet.',
    wordings: [
      'Where do I pick up the book?',
      'My request was accepted, what next?',
      'Do you deliver books?',
      'How do I contact the owner?',
      'Where can I find the owner’s number?',
    ],
  },
  {
    question: 'How long until a librarian answers my request?',
    answer:
      'They are emailed as soon as you ask, and reminded every day until they answer. You are emailed when they do. My requests shows where you are in line for each book.',
    wordings: [
      'Why is my request still pending?',
      'Nobody answered my request',
      'When will my request be approved?',
      'My request is waiting',
      'Where am I in the queue?',
    ],
  },
  {
    question: 'The book I want is on loan. What can I do?',
    answer:
      'Open the book’s page. You can ask us to tell you when it is back, and we will email you once. If another copy is free in your city, that page lists it.',
    wordings: [
      'The book is not available',
      'Can I be notified when a book is back?',
      'Someone else has the book I want',
      'Tell me when the book is available',
      'Can I reserve a book?',
    ],
  },
  {
    question: 'Can I cancel a request?',
    answer:
      'Yes, until a librarian answers it. Open My requests and cancel it there.',
    wordings: [
      'I do not want the book any more',
      'I asked for the wrong book',
      'How do I withdraw my request?',
    ],
  },
  {
    question: 'How do I lend a book of my own?',
    answer:
      'Open Books and choose to offer a book. Tell us its title, its city and how long it can be out. A librarian puts it on the shelf or tells you why not. It stays yours, and lending helps your standing in the club.',
    wordings: [
      'Can I donate a book?',
      'I have books to share with other readers',
      'How do I add my book to the library?',
      'I want to offer a book',
    ],
  },
  {
    question: 'Does it cost anything?',
    answer: 'No. Members lend each other books for free.',
    wordings: [
      'Is it free?',
      'Do I have to pay to borrow?',
      'What are the charges?',
      'Is there a membership fee?',
    ],
  },
  {
    question: 'What is my standing, or trust level?',
    answer:
      'It is worked out from how you returned books and from the books of your own that you lend. It goes up when a book comes back on time and in good condition, and down when one is late, damaged or lost. You can see it on your profile.',
    wordings: [
      'How do I become a trusted reader?',
      'Why is my trust low?',
      'How do I improve my standing?',
      'What are trust points?',
      'Why can I only borrow one book?',
      'This book is for trusted readers only',
    ],
  },
  {
    question: 'I forgot my password',
    answer:
      'On the sign-in page, choose “Forgot your password?”. We email you a link to choose a new one. If it does not come, look in your spam folder.',
    wordings: [
      'I cannot sign in',
      'How do I change my password?',
      'How do I reset my password?',
      'I did not get the password email',
    ],
  },
  {
    question: 'How do I see books in another city?',
    answer:
      'You see the books in your own city, so that you can meet the owner. If you have moved, change your city at the top of the page.',
    wordings: [
      'How do I change my city?',
      'I moved to a new city',
      'There are no books in my city',
      'Which cities are you in?',
    ],
  },
  {
    question: 'How do I leave the club?',
    answer:
      'Return any book you have, then ask a librarian here. The admin removes your account, with your profile and requests.',
    wordings: [
      'How do I delete my account?',
      'Remove my data',
      'I want to close my account',
    ],
  },
];
