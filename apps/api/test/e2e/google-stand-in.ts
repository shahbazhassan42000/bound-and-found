import type { GooglePerson } from '../../src/google/google-person.js';

/*
 * Loaded into the API under test before anything else, so that whatever it asks
 * of Google is answered here. Nothing goes to the real one.
 *
 * It keeps nothing. The code that a test brings back from Google is the whole
 * account, written out, and so is the token that the code is exchanged for.
 */

/** Someone with a Google account, as a test makes them up. */
export interface GoogleAccount {
  /** Google's own name for them. Their address can change, and this cannot. */
  sub: string;
  email: string;
  name: string;
  /** Whether Google knows that the address is theirs. It does, unless false. */
  verified?: boolean;
  /** What the People API holds. Left out, that API has not been switched on. */
  person?: GooglePerson;
}

const PHOTO = 'https://lh3.googleusercontent.com/a/face';
/** One pixel, which is enough to be a picture. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (value: string) =>
  JSON.parse(Buffer.from(value, 'base64url').toString()) as GoogleAccount;

const claims = ({ sub, email, name, verified = true }: GoogleAccount) => ({
  sub,
  email,
  email_verified: verified,
  name,
  picture: `${PHOTO}=s96-c`,
});

const whoAsks = (request: Request) =>
  decode(request.headers.get('authorization')!.replace('Bearer ', ''));

const ANSWERS: Record<string, (request: Request) => Promise<Response>> = {
  'https://oauth2.googleapis.com/token': async (request) => {
    const code = new URLSearchParams(await request.text()).get('code')!;
    return Response.json({
      access_token: code,
      // Google signs this. In exchange for a code, nobody checks: it came
      // straight from Google.
      id_token: ['e30', encode(claims(decode(code))), 'signature'].join('.'),
      expires_in: 3599,
      token_type: 'Bearer',
    });
  },
  'https://people.googleapis.com/v1/people/me': async (request) => {
    const { person } = whoAsks(request);
    if (person) return Response.json(person);
    const error = { code: 403, message: 'People API has not been used' };
    return Response.json({ error }, { status: 403 });
  },
  'https://openidconnect.googleapis.com/v1/userinfo': async (request) =>
    Response.json(claims(whoAsks(request))),
  // Only in the size that a card needs.
  [`${PHOTO}=s400-c`]: async () => new Response(PIXEL),
};

const GOOGLE =
  /^(oauth2|people|openidconnect)\.googleapis\.com$|^lh\d+\.googleusercontent\.com$/;

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!GOOGLE.test(url.hostname)) return real(input, init);
  const answer = ANSWERS[url.origin + url.pathname];
  return answer
    ? answer(new Request(input, init))
    : new Response(null, { status: 404 });
};
