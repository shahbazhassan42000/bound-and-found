import type { Metadata } from 'next';
import { Away, LegalPage, Part, Points } from '@/components/legal-page';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description:
    'What Bound and Found keeps about its members, why, who can see it, what it gets from Google, and how to have it removed.',
};

const USER_DATA_POLICY =
  'https://developers.google.com/terms/api-services-user-data-policy';
const GOOGLE_ACCESS = 'https://myaccount.google.com/permissions';

export default function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy policy"
      page="privacy"
      summary="In short: we keep what a lending library needs to lend you a book and get it back. We do not sell it, show you advertising, or share it with anyone who does not help us run the club."
    >
      <Part id="who-we-are" title="Who we are">
        <p>
          Bound and Found is a book club whose members lend each other books.
          Its librarians run the club from this site. In this policy, “we” means
          the club and the librarians who run it, and “you” means anyone who
          uses the site.
        </p>
      </Part>

      <Part id="what-we-keep" title="What we keep">
        <Points>
          <li>
            <strong>When you join:</strong> your name, email address, the city
            you live in, and your password. We keep only a scrambled form of
            your password that cannot be turned back into it, so nobody here can
            read it.
          </li>
          <li>
            <strong>Your profile:</strong> your photo, member tag, bio, what you
            like to read, what you do, your phone number, address, gender and
            date of birth. All of these are optional, and you can change or
            clear them at any time.
          </li>
          <li>
            <strong>Your borrowing:</strong> the books you ask for, notes
            between you and a librarian, when a book was lent to you, when it
            was due and when it came back, requests for more time, the day you
            told us you gave a book back, and the books you asked us to tell you
            about when they are back on the shelf.
          </li>
          <li>
            <strong>Emails we send you:</strong> a record of each one, with its
            subject, when it was sent and whether it went through. We do not
            keep the email itself.
          </li>
          <li>
            <strong>Signing in:</strong> each time you sign in, we note the
            internet (IP) address and the browser you used. This keeps you
            signed in and helps us spot misuse. We also count sign-in attempts
            from each internet address, to slow down anyone guessing passwords.
            If you sign in through your organisation, it tells us your name and
            email address.
          </li>
          <li>
            <strong>Book owners:</strong> when a librarian adds a book, they add
            its owner’s name and city, and may add a way to reach the owner.
          </li>
          <li>
            <strong>Books you offer to lend:</strong> the title and author, the
            city the book is in, how long it can be borrowed for, how a borrower
            can reach you if you say, your note to the librarians, and what a
            librarian answered.
          </li>
        </Points>
      </Part>

      <Part id="google" title="Google sign-in and Google data">
        <p>
          You can join or sign in with your Google account, or connect one later
          on your profile page. When you do, Google tells us your name, email
          address and profile picture. We use them to create or find your
          account, and if you have no photo here yet, we copy your Google photo
          to your profile.
        </p>
        <p>
          Your profile also has a button, “Fill it in from Google”, to save you
          typing. If you press it, Google asks whether to share your date of
          birth, gender, phone numbers, addresses and work with us, and you
          choose which. We read them once, add only what your profile is
          missing, and never replace anything you wrote yourself. From then on
          they are part of your profile like anything else you put there, and
          you can change or clear them.
        </p>
        <p>
          To read these details, Google gives us a key that works only for what
          you agreed to share. We keep it with your account and use it for
          nothing else. We never see your Google password, and we cannot read
          your email, contacts, calendar or files.
        </p>
        <p>
          If you also have a password here, you can disconnect Google on your
          profile page. That deletes the key and the link to your Google
          account. What was added to your profile stays until you change it. You
          can also take away our access at any time in your{' '}
          <Away href={GOOGLE_ACCESS}>Google Account</Away>.
        </p>
        <p>
          Bound and Found’s use and transfer to any other app of information
          received from Google APIs will adhere to the{' '}
          <Away href={USER_DATA_POLICY}>
            Google API Services User Data Policy
          </Away>
          , including the Limited Use requirements. We use information from
          Google only to sign you in and to fill in your profile. We do not sell
          it, use it for advertising, or use it to train AI or machine learning
          models, and we pass it to nobody except the companies under{' '}
          <a href="#services" className="link">
            Who helps us run the site
          </a>
          , which store it for us.
        </p>
      </Part>

      <Part id="who-sees-what" title="Who can see what">
        <Points>
          <li>
            <strong>You</strong> can see everything on your profile and all of
            your requests.
          </li>
          <li>
            <strong>Librarians and the admin</strong> can see your name, email
            address and city, your profile (but not your gender or date of
            birth, which only you see), what you have asked for and borrowed,
            and how often you returned a book late. They need this to answer
            requests and to get books back.
          </li>
          <li>
            <strong>Other readers</strong> cannot see your profile or what you
            borrow. A book’s page may say when it was out, but never who had it.
          </li>
          <li>
            <strong>A book owner’s</strong> contact details are shown only to
            the reader who has their book, so they can collect and return it.
          </li>
          <li>
            <strong>When you offer a book</strong>, librarians see your offer.
            Once it is on the shelf, readers in its city see your name as its
            owner. How to reach you is shown only to the reader who borrows it.
          </li>
        </Points>
      </Part>

      <Part id="how-we-use-it" title="How we use it">
        <Points>
          <li>To run your account and keep it safe.</li>
          <li>
            To lend books: to pass your requests to librarians, to put you in
            touch with a book’s owner, and to keep track of when books are due.
          </li>
          <li>
            To email you when a request is answered, a few days before a book is
            due, if it is late, and when a book you asked about is back.
            Librarians are emailed about new requests and about requests still
            waiting for an answer.
          </li>
          <li>
            To show librarians how often you returned books late, when they
            decide on your next request.
          </li>
        </Points>
        <p>
          We do not sell your information, show you advertising, or use your
          information to train AI models.
        </p>
      </Part>

      <Part id="services" title="Who helps us run the site">
        <p>
          A few companies store or send information for us, and only for us:
        </p>
        <Points>
          <li>
            <strong>Vercel</strong> hosts the site.
          </li>
          <li>
            <strong>Neon</strong> keeps our database and pictures, on Amazon Web
            Services computers in the United States.
          </li>
          <li>
            <strong>Google</strong> sends our emails through Gmail, and signs
            you in if you choose Google.
          </li>
          <li>
            When a librarian looks for a book cover, the book’s title goes to{' '}
            <strong>Open Library</strong> and <strong>Google Books</strong>.
            Nothing about you goes with it.
          </li>
        </Points>
        <p>
          We share your information with nobody else, unless the law requires
          it.
        </p>
      </Part>

      <Part id="cookies" title="Cookies">
        <p>We use only the cookies the site needs to work:</p>
        <Points>
          <li>
            one that keeps you signed in, for up to 30 days after your last
            visit
          </li>
          <li>
            a short-lived one while you sign in with Google or your organisation
          </li>
          <li>
            one that remembers the city you chose before joining, for a year
          </li>
        </Points>
        <p>There are no advertising cookies, no tracking and no analytics.</p>
      </Part>

      <Part id="how-long" title="How long we keep it">
        <Points>
          <li>
            Your account, profile and borrowing record stay for as long as you
            are a member.
          </li>
          <li>
            A link to confirm your email address lasts three days. A link to
            choose a new password lasts one hour.
          </li>
          <li>
            When an account is removed, the history of the books it borrowed
            keeps the dates they were lent and returned, but not who had them.
          </li>
        </Points>
      </Part>

      <Part id="your-choices" title="Your choices, and leaving">
        <Points>
          <li>Change or clear anything optional on your profile page.</li>
          <li>
            Disconnect Google on your profile page, if you have a password too.
          </li>
          <li>Ask us what we keep about you, or ask us to correct it.</li>
          <li>
            Leave the club. Return any book you have, then ask a librarian or
            reply to any email from us, and the admin will remove your account.
            That deletes your account, profile, photo, notes, open requests and
            the record of emails we sent you.
          </li>
        </Points>
      </Part>

      <Part id="changes" title="Changes to this policy">
        <p>
          If we change this policy, we change the date at the top of this page.
        </p>
      </Part>

      <Part id="questions" title="Questions">
        <p>
          Ask a librarian, or reply to any email from the club. Replies reach
          the people who run it.
        </p>
      </Part>
    </LegalPage>
  );
}
