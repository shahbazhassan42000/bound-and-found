/**
 * Whether an address belongs to one of a provider's domains. The list is comma
 * separated, and a subdomain counts: a@eng.acme.com belongs to acme.com.
 */
export function emailMatchesDomain(email: string, domains: string): boolean {
  const host = email.toLowerCase().split('@').at(-1) ?? '';
  return domains
    .toLowerCase()
    .split(',')
    .map((domain) => domain.trim())
    .filter(Boolean)
    .some((domain) => host === domain || host.endsWith(`.${domain}`));
}
