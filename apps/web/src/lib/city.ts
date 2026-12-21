const A_YEAR = 60 * 60 * 24 * 365;

/*
 * A visitor has no account to keep their city in, so it is kept in a cookie.
 * The sign-up form starts from it.
 */
const write = (value: string, extra = '') => {
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `city=${encodeURIComponent(value)}; path=/; samesite=lax${secure}${extra}`;
};

export const rememberCity = (name: string) =>
  write(name, `; max-age=${A_YEAR}`);

/** Waved away. Ask again on their next visit, not on their next page. */
export const askCityLater = () => write('');
