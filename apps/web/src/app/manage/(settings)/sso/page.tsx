import type { Metadata } from 'next';
import type { SamlSetup } from '@contract';
import { ConfirmButton } from '@/components/confirm-button';
import { read, requireAdmin } from '@/lib/server-api';
import { ProviderForm } from './provider-form';

export const metadata: Metadata = { title: 'SAML sign-in' };

export default async function SamlPage() {
  await requireAdmin();
  const setup = await read<SamlSetup>('/api/manage/sso');
  return (
    <>
      <h1 className="text-[34px]">SAML sign-in</h1>
      <p className="mt-3 text-[17px] text-slate">
        Let everyone at a university or company join with the account they
        already have there. Their IT team gives you a metadata file, and you
        give them two addresses.
      </p>
      {setup.providers.length > 0 && (
        <ul className="mt-8 flex flex-col gap-5">
          {setup.providers.map((provider) => (
            <li key={provider.id} className="card text-[17px]">
              <h2 className="text-[22px]">{provider.id}</h2>
              <p className="text-slate">
                For addresses at {provider.domain.split(',').join(', ')}
              </p>
              <dl className="mt-4 flex flex-col gap-3">
                <Address label="They sign in at" value={provider.entryPoint} />
                <Address label="Reply address (ACS)" value={provider.acsUrl} />
                <Address label="Our metadata" value={provider.metadataUrl} />
              </dl>
              <div className="mt-4">
                <ConfirmButton
                  label="Remove"
                  question={`Stop sign-in through ${provider.id}?`}
                  yes="Remove it"
                  no="Keep it"
                  method="DELETE"
                  path={`/api/manage/sso/${provider.id}`}
                >
                  People who joined this way cannot sign in until you add it
                  again.
                </ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-12 border-t-2 border-burgundy pt-9">
        <h2 className="mb-7 text-[26px]">Add an organisation</h2>
        <ProviderForm entityId={setup.entityId} acsUrlBase={setup.acsUrlBase} />
      </section>
    </>
  );
}

const Address = ({ label, value }: { label: string; value: string | null }) =>
  value && (
    <div>
      <dt className="text-[15px] text-slate">{label}</dt>
      <dd className="break-all">{value}</dd>
    </div>
  );
