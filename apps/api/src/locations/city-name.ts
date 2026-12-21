/** Tidies what someone typed: "  LAHORE " and "lahore" both become "Lahore". */
export function tidyCityName(input: string): string {
  const name = input.normalize('NFC').trim().replace(/\s+/g, ' ');
  const lower = name.toLocaleLowerCase('en');
  const upper = name.toLocaleUpperCase('en');
  if (name !== lower && name !== upper) return name;
  // All one case, so give each word a capital. Scripts without case, such as
  // Urdu, pass through unchanged.
  return lower.replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => {
    return gap + letter.toLocaleUpperCase('en');
  });
}

/** Two spellings with the same slug are the same city. */
export function citySlug(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
