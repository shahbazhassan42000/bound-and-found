import type { Condition, SettledAs, Trust } from '@contract';

export const TRUST: Record<Trust['level'], string> = {
  new: 'New here',
  low: 'Low trust',
  good: 'Good standing',
  trusted: 'Trusted',
};

/** What a librarian can say of a book that is back. */
export const CONDITION: Record<Condition, string> = {
  good: 'Good, as it was lent',
  worn: 'Small marks or wear',
  damaged: 'Damaged',
  lost: 'Lost',
};

/** The same, in the middle of a list. */
export const CAME_BACK: Record<Condition, string> = {
  good: 'in good condition',
  worn: 'small marks or wear',
  damaged: 'damaged',
  lost: 'lost',
};

/** How a reader put right a book they damaged or lost. */
export const SETTLED: Record<SettledAs, string> = {
  repaired: 'Repaired it',
  replaced: 'Replaced it',
  agreed: 'Agreed something else with the owner',
};

/** The same, after "put right:". */
export const PUT_RIGHT: Record<SettledAs, string> = {
  repaired: 'repaired',
  replaced: 'replaced',
  agreed: 'agreed with the owner',
};
