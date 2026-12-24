import type { Trust } from '@contract';
import { TRUST } from '@/lib/trust';

/** Beside a name, for the two levels that change how a librarian decides. */
export const TrustLabel = ({ trust: { level } }: { trust: Trust }) =>
  (level === 'low' || level === 'trusted') && (
    <>
      <span className={level === 'low' ? 'label-late' : 'label-note'}>
        {TRUST[level]}
      </span>{' '}
    </>
  );
