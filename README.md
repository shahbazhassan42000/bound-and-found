# Bound and Found

A lending library for a book club. Readers see the books in their own city and
ask to borrow them. If one is on loan, they can ask to be told when it is back.
Librarians answer each request, set the date due, and can see what is late and
who has been late before. A reader who needs longer can ask for more time.

Librarians and the admin borrow books too. A switch at the top of every page takes
them from the desk to the reader's side, and back.

| Folder     | What it is                                                           |
| ---------- | -------------------------------------------------------------------- |
| `apps/api` | NestJS. Accounts, books, requests, the help bot, emails, reminders   |
| `apps/web` | Next.js. The pages. It reads everything from the API                 |
| `neon.ts`  | What the Neon project needs: a database and a private `books` bucket |

## Run it on your computer

You need Node 24 (`nvm use` picks it up).

```bash
npm install
cp .env.example .env      # then fill it in
npm run db:migrate        # makes the tables and the admin account
npm run dev               # http://localhost:3000
```

To sign in for the first time, run `npm run admin:link` and open the link it
prints. It lets the admin choose a password. Once email works, "Forgot your
password?" does the same.

**`.env` points at the live library** if you pulled it from the `production`
branch: a book you delete on your computer is gone from the site too. To try
things on a copy, switch to a branch of your own. It holds the same books and
covers, and deletes itself after a week.

```bash
neon checkout dev --create    # work on a copy
neon checkout production      # go back
```

## Who can do what

**Librarians** add, edit and hide books, and answer requests. A hidden book is off
the shelves until someone shows it again. Whoever has it, or has already asked for
it, still sees it. Each book has a preview with everyone who has had it and how it
came back. The Readers page lists what each person has borrowed, what they have
now and how many days are left.

A book can have several copies, each with its own owner, city, loans and queue.
"Add a copy" on a book's page adds one. Adding a book whose title is already listed
says so, and leads to that book. The title, author and cover are shared, so
editing them on one copy changes them all.

Available books come first, at the desk and on the readers' shelves, then the
requested ones, and books on loan come last. Within each of those, the most wanted
are first: a request counts as five times someone opened the book's page, and
copies count together.

**The admin** does all of that, adds librarians under Settings, and has a Users
page to:

- add a reader, who gets an email to choose a password
- send someone a link to choose a new password. The old one works until they do
- put an account on hold. They are signed out and stay out until they are let back
  in, and requests they were waiting on are declined
- remove an account, once its books are back. Its profile and requests go too. The
  loans stay in the history of each book, without a name

**Readers** find a book with several copies on the shelf once, and its page lists
the others. They can ask for one copy of a book at a time.

They see when a book was out before, but never with whom. A reader who has
given a book back presses "I've given it back" under My requests and picks the
day. The book stays on loan to them until a librarian checks with the owner:
"Yes, it is back" puts it on the shelf with the reader's day as the day it came
back, and "Not back yet" tells the reader why. Until a librarian answers, the
reader can undo it, and no reminders are sent about that book. Marking the book
as returned also answers it.

A reader can also offer a book of their own to lend, from the shelves or from My
requests. The offer waits on the librarians' requests page and in their bell. Any
librarian can put it on the shelf through the usual book form, filled in from the
offer, or decline it with a note. Two librarians answering at once cannot list it
twice. The reader can take an offer back until it is answered.

## Email

Set `SMTP_USER` and `SMTP_PASS`. For Gmail, `SMTP_PASS` is an
[app password](https://myaccount.google.com/apppasswords), which needs 2-step
verification turned on.

**Email has to work before people can join.** Someone who signs up with an email
and a password is not in until they open the link we send them. It works for 3
days, and signing in sends another. Until `SMTP_PASS` is set, the alerts page says
that email is off, and on your own computer the API prints each email in the
terminal instead. Google, SAML and a link from the admin confirm an address
without that email.

Everyone's emails are on from the start. Librarians can turn off any of theirs, or
all of them at once, under Settings, then Email alerts. Readers always get theirs.

| When                              | Who is told                                  |
| --------------------------------- | -------------------------------------------- |
| A librarian adds a book           | The admin, unless they added it themselves   |
| A reader asks for a book          | Every librarian                              |
| A request is accepted or declined | The reader. If accepted, also the librarian  |
| Someone else got the book         | The readers who were behind them             |
| A reader asks for more time       | Every librarian                              |
| More time is given or declined    | The reader                                   |
| A reader says a book is back      | Every librarian                              |
| A librarian says it is not back   | The reader                                   |
| A reader offers a book to lend    | Every librarian                              |
| Their book is listed or declined  | The reader                                   |
| The help bot has no answer        | Every librarian, once while it is waiting    |
| A librarian answers a question    | The reader, if they do not have it open      |
| A book on loan comes back         | The readers who asked to be told, once       |
| A loan ends or its remark changes | The book's owner, if they have an account    |
| A book was damaged or lost        | The reader who had it                        |
| They put it right                 | The reader                                   |
| An owner disagrees with a remark  | Every librarian                              |
| Nobody has answered for 24 hours  | Every librarian, once a day                  |
| Mondays, or a day they pick       | Each librarian, if anything is still waiting |
| 3 days before a book is due       | The reader, and the librarian who lent it    |
| A book is late                    | Both, the next day and then once a week      |

The last four are sent by a job that runs every hour. `npm run reminders` runs it
by hand. Running it twice does not send anything twice. On a librarian's reminder
day, the reminder takes the place of the daily email.

## Profiles

Readers, librarians and the admin each have one: a photo, a member tag, a bio,
what they like to read, their work, phone, address, gender and date of birth.
Only the name has to be there. The photo, or their initials until there is one, is
at the top of every page beside the bell.

When a book comes back, the librarian says what condition it is in: good, small
marks or wear, damaged, or lost, with a remark if they like. It can be added or
corrected later, from the history of the book or the reader. A lost book ends its
loan and is hidden. The reader is emailed if a book was damaged or lost.

A reader who damaged or lost a book can repair it, replace it, or agree something
else with its owner. "They put it right", in the same history, notes that and gives
most of the points back. Changing the condition of the book undoes it.

Photos can be added to a loan, up to six of the book as it was lent and six as it
came back. The reader adds them under My requests while they have the book, and
librarians from the On loan page, when they mark it returned, or later from its
history. Each says which day it was added and by whom, so one added after the fact
shows. Only the reader, the book's owner and librarians are shown them.

An owner with an account is emailed when a loan of their book ends, with what the
librarian said but not who had it. That is the reader who offered the book, or
whoever has confirmed the email address given as the owner's contact. Under My
requests they say whether it is right. If not, librarians are emailed, and it waits
on their requests page until one of them saves the remark again, changed or not.

From this each card gets a standing: "New here", "Low trust", "Good standing" or
"Trusted". It is worked out from points each time, in
`apps/api/src/trust/trust.ts`:

| What happened                                 | Points |
| --------------------------------------------- | ------ |
| A book came back on time                      | 1      |
| A book came back late                         | -1     |
| It was in good condition                      | 1      |
| It was damaged                                | -3     |
| It was lost                                   | -5     |
| It was damaged or lost, and then put right    | -1     |
| A book of their own is in the library to lend | 3 each |

Below 0 is low trust, and 10 or more is trusted. Librarians see it beside the
reader's name on every request. Only books that a reader offered through the site
count as their own.

Someone with low trust can ask for one book at a time, for up to 14 days. A
librarian can still lend it to them for longer. An owner, or a librarian for them,
can also choose to lend a book to trusted readers only. Everyone sees that book on
the shelf, but only a trusted reader can ask for it. Nobody can ask for a book of
their own.

A librarian can open a member's card from any request, or from the Readers page.
Gender, date of birth and age are not on it: the API sends those to the person
themselves and to nobody else. Readers cannot open each other's cards.

A reader's card also shows how many books they have brought back, which ones came
back late and by how many days, and what is overdue now. Readers see the same on
their own. A librarian who marks an overdue book as returned is asked which day it
came back, so hearing of it late does not count against the reader.

## Questions, and the help bot

`/help` has the common questions, for anyone, and a chat for readers who are signed
in. The same chat opens from the Help button on every page of the reader's side. A
bot answers first. It costs nothing to run and no AI company is involved: it
compares the reader's words with the answers librarians have written, allowing for
other words for the same thing and for spelling mistakes
(`apps/api/src/help/match.ts`). It never makes an answer up.

- If it is sure, it answers, and asks whether that helped.
- If a few answers come close, it asks which one was meant.
- If it has no answer, or the reader sends a voice note or asks for a person, the
  chat waits for a librarian. They are emailed, and it shows in their bell.

It learns in two ways. When an answer helps, the bot remembers how the reader asked,
so the next one who asks that way gets it at once. If that later turns out wrong for
someone, it forgets. And a librarian who has answered a question in a chat can press
"Teach the bot this answer". Under Questions, "What the bot knows" lists every
answer, with how often it was asked and how often it helped.

Librarians share every chat. Each sees who else has it open, who is typing and how
far each has read, in the list of chats too, so two of them do not answer at once.
After a librarian answers, the bot stays out of that chat for 12 hours, or until
someone hands it back. Voice notes can be up to two minutes long.

Chats keep themselves up to date through
[Neon Realtime](https://neon.com/docs/realtime/overview), which is in beta and free
while it is. If `NEON_REALTIME_URL` and `NEON_REALTIME_SECRET` are not set, or it
stops working, an open chat asks the API every few seconds instead. The site also
needs `NEON_REALTIME_URL` when it is built, to let browsers connect to it. A new
address for the site has to be added to `allowedOrigins` in `neon.ts`.

## Other ways to sign in

**SAML.** Sign in as the admin and open Settings, then SAML sign-in. The page
gives the two addresses your identity provider asks for, and takes its metadata
in return.

**Google.** Create an OAuth client for a web application in the
[Google Cloud console](https://console.cloud.google.com/apis/credentials) with
the redirect address `https://<your site>/api/auth/callback/google`. Then set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. People can sign up and sign in with
it, and someone who already has an account can connect theirs under Account
settings.

Signing in brings a name, an email address and a photo. "Fill it in from Google",
on a profile, also asks for a phone number, address, work, gender and date of
birth, and adds what is still blank. Google wants three things before it will
share those:

1. The [People API](https://console.cloud.google.com/apis/library/people.googleapis.com)
   turned on.
2. These scopes added to the consent screen, under Data Access:
   `user.phonenumbers.read`, `user.addresses.read`, `user.organization.read`,
   `user.gender.read` and `user.birthday.read`.
3. The app sent for verification, because the scopes are sensitive. Until Google
   approves it, people see a warning that the app is not verified, and only 100 of
   them can go on. Google asks for a home page, a privacy policy and terms of
   service: they are `/`, `/privacy` and `/terms`, and the home page links to the
   other two. It also wants the site verified in Search Console, which the
   `google-site-verification` tag in `apps/web/src/app/layout.tsx` does.

After that, set `GOOGLE_ASK_FOR_DETAILS=true` to ask for all of it whenever someone
signs in with Google, so that a new profile starts out filled in. Leave it unset
until then, or everyone who signs in gets the warning.

## Put it online

```bash
npm run db:migrate            # only when apps/api/drizzle has something new
vercel deploy --prod
```

GitHub is connected to the Vercel project, so pushing to `main` deploys as well.
It does not run the migrations: do that first. Code that needs a new table fails
on the live site from the moment it is deployed until the migration has run.

`vercel.json` splits the project into three parts that go out together: the site,
the API under `/api`, and the hourly job, which has no public address. They run
in Cleveland, next to the database. This uses
[Services](https://vercel.com/docs/services) and
[Schedules](https://vercel.com/docs/schedules), which Vercel still calls beta.

Vercel needs `DATABASE_URL`, the four `AWS_` settings, `ADMIN_EMAIL`,
`BETTER_AUTH_SECRET`, `CLUB_TIMEZONE`, the two `NEON_REALTIME_` settings and the
`SMTP_` settings. A change to them takes effect with the next deployment.

## Check your work

```bash
npm run typecheck && npm run lint && npm test
npm run build && npm run test:e2e
```

The end-to-end tests make a temporary Neon branch, run the built site against it
with a mail server that delivers nothing, and delete the branch. They never touch
the live library. They need the Neon CLI (`npm i -g neon`, then `neon login`).

To change the database, edit `apps/api/src/database/schema.ts` and run
`npm run db:generate`.
