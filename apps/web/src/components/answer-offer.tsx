'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ManagedOffer } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { FormProblem, TextArea } from './form';

/** Where a librarian puts an offer on the shelf: the usual book form. */
export const shelfOffer = (offer: Pick<ManagedOffer, 'id'>) =>
  `/manage/books/new?offer=${offer.id}`;

/** "Put it on the shelf", and "Decline", for an offer still waiting. */
export function OfferButtons({
  offer,
  onDecline,
  onOpen,
}: {
  offer: ManagedOffer;
  onDecline: (offer: ManagedOffer) => void;
  /** Called as the book form opens, so a panel can close. */
  onOpen?: () => void;
}) {
  return (
    <div className="split split-small">
      <Link href={shelfOffer(offer)} className="btn btn-solid" onClick={onOpen}>
        Put it on the shelf
      </Link>
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => onDecline(offer)}
      >
        Decline
      </button>
    </div>
  );
}

/** Saying no to an offer. The desk and the bell both open this. */
export function DeclineOfferDialog({
  offer,
  onClose,
}: {
  offer: ManagedOffer | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={offer !== null}
      onClose={onClose}
      title={
        offer && (
          <>
            Decline <bdi>{offer.reader.name}</bdi>’s offer
          </>
        )
      }
    >
      {offer && <DeclineForm offer={offer} onClose={onClose} />}
    </Dialog>
  );
}

function DeclineForm({
  offer,
  onClose,
}: {
  offer: ManagedOffer;
  onClose: () => void;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          `/api/manage/offers/${offer.id}/decline`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      <p className="text-[17px]">
        <bdi>{offer.title}</bdi> stays with them. We will email them to say so.
      </p>
      <TextArea
        label="Tell them why (optional)"
        name="note"
        maxLength={500}
        hint="The reader will see this."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Decline the offer
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}

/** The two buttons with their dialog, for a page to drop in beside an offer. */
export function AnswerOffer({ offer }: { offer: ManagedOffer }) {
  const [declining, setDeclining] = useState<ManagedOffer | null>(null);
  return (
    <>
      <OfferButtons offer={offer} onDecline={setDeclining} />
      <DeclineOfferDialog
        offer={declining}
        onClose={() => setDeclining(null)}
      />
    </>
  );
}
