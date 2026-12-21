# Bound and Found

A lending library for a book club. Readers see the books in their own city and
ask to borrow them. Librarians answer each request, set the date due, and can
see what is late.

| Folder     | What it is                                                           |
| ---------- | -------------------------------------------------------------------- |
| `apps/api` | NestJS. Accounts, books, covers, requests, emails and reminders      |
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

## Email

Set `SMTP_USER` and `SMTP_PASS`. For Gmail, `SMTP_PASS` is an
[app password](https://myaccount.google.com/apppasswords), which needs 2-step
verification turned on. Until it is set, everything else works and the alerts
page says that email is off.

Everyone's emails are on from the start. Librarians can turn off any of theirs, or
all of them at once, under Settings, then Email alerts. Readers always get theirs.

| When                              | Who is told                                  |
| --------------------------------- | -------------------------------------------- |
| A reader asks for a book          | Every librarian                              |
| A request is accepted or declined | The reader. If accepted, also the librarian  |
| Someone else got the book         | The readers who were behind them             |
| A request has waited 24 hours     | Every librarian, once a day                  |
| Mondays, or a day they pick       | Each librarian, if anything is still waiting |
| 3 days before a book is due       | The reader, and the librarian who lent it    |
| A book is late                    | Both, the next day and then once a week      |

The last four are sent by a job that runs every hour. `npm run reminders` runs it
by hand. Running it twice does not send anything twice. On a librarian's reminder
day, the reminder takes the place of the daily email.

## Profiles

Readers, librarians and the admin each have one: a photo, a member tag, a bio,
what they like to read, their work, phone, address, gender and date of birth.
Only the name has to be there.

A librarian can open a member's card from any request. Gender, date of birth and
age are not on it: the API sends those to the person themselves and to nobody
else. Readers cannot open each other's cards.

## Other ways to sign in

**SAML.** Sign in as the admin and open Settings, then SAML sign-in. The page
gives the two addresses your identity provider asks for, and takes its metadata
in return.

**Google.** Create an OAuth client for a web application in the
[Google Cloud console](https://console.cloud.google.com/apis/credentials) with
the redirect address `https://<your site>/api/auth/callback/google`. Then set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Put it online

```bash
npm run db:migrate            # only when apps/api/drizzle has something new
vercel deploy --prod
```

`vercel.json` splits the project into three parts that go out together: the site,
the API under `/api`, and the hourly job, which has no public address. They run
in Cleveland, next to the database. This uses
[Services](https://vercel.com/docs/services) and
[Schedules](https://vercel.com/docs/schedules), which Vercel still calls beta.

Vercel needs `DATABASE_URL`, the four `AWS_` settings, `ADMIN_EMAIL`,
`BETTER_AUTH_SECRET`, `CLUB_TIMEZONE` and the `SMTP_` settings. A change to them
takes effect with the next deployment.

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
