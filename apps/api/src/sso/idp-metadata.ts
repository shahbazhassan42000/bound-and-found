import * as saml from 'samlify';

/**
 * Finds the sign-in address in an identity provider's metadata file. Returns
 * null when the file is not SAML metadata, or has no address we can use.
 */
export function signInAddress(metadata: string): string | null {
  // The files we want never need a DOCTYPE, and one can carry entity tricks.
  if (/<!DOCTYPE/i.test(metadata)) return null;
  try {
    const provider = saml.IdentityProvider({ metadata });
    const address = provider.entityMeta.getSingleSignOnService('redirect');
    if (typeof address !== 'string') return null;
    return new URL(address).protocol === 'https:' || isLocal(address)
      ? address
      : null;
  } catch {
    return null;
  }
}

const isLocal = (address: string) =>
  ['localhost', '127.0.0.1'].includes(new URL(address).hostname);
