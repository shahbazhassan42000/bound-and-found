import type { AccountStatus } from '@contract';

/** Why someone is not coming in, when they are not. */
export const AccountStanding = ({ status }: { status: AccountStatus }) => {
  switch (status) {
    case 'on_hold':
      return <span className="label-note">On hold</span>;
    case 'invited':
      return <p className="text-burgundy">Has not set a password yet</p>;
    case 'unconfirmed':
      return <p className="text-burgundy">Has not confirmed their email yet</p>;
    case 'active':
      return null;
  }
};
