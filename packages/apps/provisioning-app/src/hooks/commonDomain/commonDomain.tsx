import { useMutation, useQuery } from '@tanstack/react-query';
import axios, { AxiosError } from 'axios';
import { Region } from '../../helpers/region';
import { forgetSignupPass, withSignupPass } from '../../helpers/signupPass';

export type DnsRecordStatus =
  | 'unknown'
  | 'success'
  | 'domainOrRecordNotFound'
  | 'incorrectValue'
  | 'multipleRecordsNotSupported'
  | 'aaaaRecordsNotSupported'
  | 'noAuthorativeNameServer';

export interface DnsRecord {
  type: string;
  name: string;
  value: string;
  description: string;
  status: DnsRecordStatus;
  records?: Record<string, string[]>;
  // Server-side this reads "excluded from IsDomainDnsReady" rather than
  // "unimportant" (Odin.Services/Registry/Registration/DnsConfig.cs): the
  // 200/202 verdict this app trusts is computed from the NOT-optional records
  // alone. Today it flags the email set - MX, SPF, _dmarc, _mta-sts, _smtp._tls
  // and the mta-sts CNAME - which a server only sends when tenant mail is on.
  optional?: boolean;
}

export type DnsConfig = Array<DnsRecord>;

//

// NOTE: there is deliberately no client-side "are the DNS records valid" rule here.
// The server owns that rule (DnsLookupService.AreDnsLookupsSuccessful) and reports the
// verdict through the own-domain-dns-status HTTP code (200 valid / 202 not yet), which
// useFetchOwnDomainDnsConfig surfaces as OwnDomainDnsStatus.success.

// //

// export const useDidDnsRecordsPropagate = (domain: string) => {
//   const root = '//' + window.location.host + '/api/registration/v1';

//   const didDnsRecordsPropagete = async (domain: string): Promise<boolean> => {
//     if (!domain) {
//       return Promise.resolve(false);
//     }

//     const response = await axios.get(root + `/registration/did-dns-records-propagate/${domain}`);
//     return response.data;
//   };

//   return {
//     fetchDidDnsRecordsPropagate: useQuery<boolean, AxiosError>(
//       ['did-dns-records-propagate', domain],
//       () => didDnsRecordsPropagete(domain),
//       {
//         enabled: !!domain,
//         refetchInterval: (propagated) => (!propagated ? 2000 : false),
//         refetchOnWindowFocus: false,
//         retry: false,
//       }
//     ),
//   };
// };

//

export const useCanConnectToDomain = (domain: string, port: number) => {
  const root = '//' + window.location.host + '/api/registration/v1';

  const canConnectToDomain = async (domain: string, port: number): Promise<boolean> => {
    if (!domain) {
      return Promise.resolve(false);
    }

    const response = await axios.get(root + `/registration/can-connect-to/${domain}/${port}`);
    return response.data;
  };

  return {
    fetchCanConnectToDomain: useQuery<boolean, AxiosError>({
      queryKey: ['can-connect-to-domain', domain, port],
      queryFn: () => canConnectToDomain(domain, port),
      enabled: !!domain,
      refetchInterval: (query) => (!query.state.data?.valueOf() ? 1000 : false),
      refetchOnWindowFocus: false,
      retry: false,
    }),
  };
};

//

export const useDomainHasValidCertificate = (domain: string, enabled: boolean) => {
  const root = '//' + window.location.host + '/api/registration/v1';

  const domainHasValidCertificate = async (domain: string): Promise<boolean> => {
    if (!domain) {
      return Promise.resolve(false);
    }

    const response = await axios.get(root + `/registration/has-valid-certificate/${domain}`);
    return response.data;
  };

  return {
    fetchDomainHasValidCertificate: useQuery<boolean, AxiosError>({
      queryKey: ['has-valid-certificate', domain],
      queryFn: () => domainHasValidCertificate(domain),
      enabled,
      initialData: false,
      refetchInterval: (query) => (!query.state.data?.valueOf() ? 1000 : false),
      refetchOnWindowFocus: false,
      retry: false,
    }),
  };
};

//

type CreateIdentityKey = {
  domain: string;
  email: string;
  planId: string;
  invitationCode: string | null;
  // Telemetry only: what actually routes a signup to a region is the host this
  // page was served from (helpers/regionRouting.ts); odin-core never reads this.
  // Null when detection came up empty and no region was picked.
  region?: Region | null;
};

export const useCreateIdentity = () => {
  const root = '//' + window.location.host + '/api/registration/v1';

  const createIdentity = async (identity: CreateIdentityKey): Promise<string> => {
    const url = root + `/registration/create-identity-on-domain/${identity.domain}`;
    const query = identity.region ? `?${new URLSearchParams({ region: identity.region })}` : '';

    const response = await withSignupPass(identity.domain, identity.invitationCode, (headers) =>
      axios.post(
        url + query,
        {
          email: identity.email,
          planId: identity.planId,
          invitationCode: identity.invitationCode,
        },
        { headers }
      )
    );
    forgetSignupPass(identity.domain);
    return response.data;
  };

  return {
    createIdentity: useMutation<string, Error, CreateIdentityKey>({
      mutationFn: createIdentity,
    }),
  };
};
