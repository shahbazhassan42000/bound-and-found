interface Props {
  person: { name: string; photoUrl: string | null };
  /** `portrait` on a card, `avatar` in a list or the header. */
  className: string;
}

/** Someone's photo, or their initials until they add one. */
export const Portrait = ({ person, className }: Props) =>
  person.photoUrl ? (
    <img src={person.photoUrl} alt="" className={className} />
  ) : (
    <span className={className} aria-hidden="true">
      {initials(person.name)}
    </span>
  );

/** From their first and last names: "AL" for Ada King Lovelace. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 && words.at(-1)]
    .map((word) => (word ? [...word][0] : ''))
    .join('')
    .toUpperCase();
}
