'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SamlSetup } from '@contract';
import { Field, FormProblem, Saved, TextArea } from '@/components/form';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export function ProviderForm({
  entityId,
  acsUrlBase,
}: Pick<SamlSetup, 'entityId' | 'acsUrlBase'>) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [id, setId] = useState('');
  const [added, setAdded] = useState(0);
  return (
    <form
      key={added}
      className="flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send('POST', '/api/manage/sso', Object.fromEntries(form));
        setId('');
        setAdded(added + 1);
        router.refresh();
      })}
    >
      <Field
        label="Short name"
        name="id"
        required
        maxLength={40}
        autoCapitalize="none"
        spellCheck={false}
        value={id}
        onChange={(event) => setId(event.target.value)}
        hint="Small letters, numbers and dashes, like city-university."
        problem={problem}
      />
      <div className="card text-[17px]">
        <p>Give their IT team these two addresses.</p>
        <dl className="mt-3 flex flex-col gap-3">
          <div>
            <dt className="text-[15px] text-slate">Entity ID</dt>
            <dd className="break-all">{entityId}</dd>
          </div>
          <div>
            <dt className="text-[15px] text-slate">Reply address (ACS)</dt>
            <dd className="break-all">
              {acsUrlBase}
              {id.trim().toLowerCase() || 'short-name'}
            </dd>
          </div>
        </dl>
      </div>
      <Field
        label="Email domain"
        name="domain"
        required
        autoCapitalize="none"
        spellCheck={false}
        placeholder="example.edu"
        hint="Only people with an address here can use it. Separate more than one with commas."
        problem={problem}
      />
      <TextArea
        label="Their metadata"
        name="metadata"
        required
        rows={6}
        spellCheck={false}
        hint="Paste the whole XML file their IT team gives you."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="flex flex-wrap items-center gap-5">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Add this organisation
        </button>
        <Saved shown={added > 0}>Added</Saved>
      </div>
    </form>
  );
}
