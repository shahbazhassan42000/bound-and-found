import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import * as saml from 'samlify';

saml.setSchemaValidator({ validate: async () => 'not checked here' });

const BASIC = 'urn:oasis:names:tc:SAML:2.0:attrname-format:basic';
const EMAIL = 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress';

export interface Person {
  email: string;
  givenName: string;
  surname: string;
}

/** A university's sign-in server, as far as our side can tell. */
export function identityProvider(workdir: string, name: string) {
  const key = join(workdir, `${name}.key`);
  const certificate = join(workdir, `${name}.crt`);
  execFileSync(
    'openssl',
    `req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=${name}`
      .split(' ')
      .concat('-keyout', key, '-out', certificate),
    { stdio: 'ignore' },
  );
  const body = readFileSync(certificate, 'utf8').replace(
    /-----[^-]+-----|\s/g,
    '',
  );
  const metadata = `<?xml version="1.0"?>
<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="https://${name}/idp">
  <md:IDPSSODescriptor WantAuthnRequestsSigned="false" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <md:KeyDescriptor use="signing"><ds:KeyInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:X509Data><ds:X509Certificate>${body}</ds:X509Certificate></ds:X509Data></ds:KeyInfo></md:KeyDescriptor>
    <md:NameIDFormat>${EMAIL}</md:NameIDFormat>
    <md:SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="https://${name}/sso"/>
  </md:IDPSSODescriptor>
</md:EntityDescriptor>`;

  const provider = saml.IdentityProvider({
    metadata,
    privateKey: readFileSync(key, 'utf8'),
    loginResponseTemplate: {
      context: saml.SamlLib.defaultLoginResponseTemplate.context,
      attributes: ['email', 'givenName', 'surname'].map((attribute) => ({
        name: attribute,
        valueTag: attribute,
        nameFormat: BASIC,
        valueXsiType: 'xs:string',
      })),
    },
  });

  return {
    metadata,
    /** Signs someone in, and returns the form their browser would post to us. */
    async answer(requestUrl: string, ourMetadata: string, person: Person) {
      const query = new URL(requestUrl).searchParams;
      const request = inflateRawSync(
        Buffer.from(query.get('SAMLRequest') ?? '', 'base64'),
      ).toString();
      const requestId = /\sID="([^"]+)"/.exec(request)?.[1] ?? '';

      const us = saml.ServiceProvider({ metadata: ourMetadata });
      const acs = us.entityMeta.getAssertionConsumerService('post') as string;
      const now = Date.now();
      const soon = new Date(now + 5 * 60_000).toISOString();
      const { context } = await provider.createLoginResponse(
        us,
        { extract: { request: { id: requestId } } },
        'post',
        person as unknown as Record<string, unknown>,
        (template: string) => {
          const id = `_${randomUUID()}`;
          return {
            id,
            context: saml.SamlLib.replaceTagsByValue(template, {
              ID: id,
              AssertionID: `_${randomUUID()}`,
              Issuer: `https://${name}/idp`,
              IssueInstant: new Date(now).toISOString(),
              Destination: acs,
              AssertionConsumerServiceURL: acs,
              SubjectRecipient: acs,
              Audience: us.entityMeta.getEntityID(),
              EntityID: us.entityMeta.getEntityID(),
              InResponseTo: requestId,
              StatusCode: 'urn:oasis:names:tc:SAML:2.0:status:Success',
              NameIDFormat: EMAIL,
              NameID: person.email,
              ConditionsNotBefore: new Date(now - 60_000).toISOString(),
              ConditionsNotOnOrAfter: soon,
              SubjectConfirmationDataNotOnOrAfter: soon,
              AuthnStatement: '',
              attrEmail: person.email,
              attrGivenName: person.givenName,
              attrSurname: person.surname,
            }),
          };
        },
      );
      return {
        address: acs,
        form: new URLSearchParams({
          SAMLResponse: context,
          RelayState: query.get('RelayState') ?? '',
        }),
      };
    },
  };
}
