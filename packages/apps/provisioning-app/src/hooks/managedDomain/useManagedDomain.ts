import axios, { AxiosError } from 'axios';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Region } from '../../helpers/region';
import { domainFromPrefixAndApex } from '../../helpers/common';
import { withSignupPass } from '../../helpers/signupPass';

const root = '//' + window.location.host + '/api/registration/v1';

export interface ManagedDomainApex {
  apex: string;
  prefixLabels: string[];
}

//

export const useFetchManagedDomainsApexes = () => {
  const fetchManagedDomains = async (): Promise<ManagedDomainApex[]> => {
    const response = await axios.get(root + '/registration/managed-domain-apexes');
    return response.data;
  };

  return {
    fetchManagedDomainApexes: useQuery<ManagedDomainApex[], AxiosError>({
      queryKey: ['managed-domain-apexes'],
      queryFn: () => fetchManagedDomains(),
      // Server config; the route guard and the signup page both mount an
      // observer on this key, and without a staleTime that is two GETs
      staleTime: 1000 * 60 * 5,
    }),
  };
};

//

export const useFetchIsManagedDomainAvailable = (prefix: string, apex: string) => {
  const fetchIsManagedDomainAvailable = async (): Promise<boolean> =>
    await axios
      .get(root + `/registration/is-managed-domain-available/${apex}/${prefix}`)
      .then((response) => response.data);

  return {
    fetchIsManagedDomainAvailable: useQuery<boolean, AxiosError>({
      queryKey: ['is-managed-domain-available', apex, prefix],
      queryFn: fetchIsManagedDomainAvailable,
      // An empty prefix would otherwise resolve as "taken" rather than "unknown"
      enabled: !!prefix && !!apex,
      // Long enough that stepping back from the confirm step doesn't re-check a
      // name the user just saw confirmed
      staleTime: 1000 * 30,
      refetchOnWindowFocus: true, // The available status may have changed on the server
      retry: false,
    }),
  };
};

//

export const useCreateManagedDomain = () => {
  type PrefixAndApex = {
    domainPrefix: string;
    domainApex: string;
    invitationCode: string | null;
    // Telemetry only: the region is routed by hostname
    // (helpers/regionRouting.ts), so by the time this is sent the cluster has
    // already been decided. odin-core does not read it.
    region?: Region | null;
  };

  const createManagedDomain = async ({
    domainPrefix,
    domainApex,
    invitationCode,
    region,
  }: PrefixAndApex): Promise<void> => {
    const url = root + `/registration/create-managed-domain/${domainApex}/${domainPrefix}`;

    const params = new URLSearchParams();
    if (invitationCode) params.set('invitation-code', invitationCode);
    if (region) params.set('region', region);

    const query = params.toString();
    await withSignupPass(
      domainFromPrefixAndApex(domainPrefix, domainApex),
      invitationCode,
      (headers) => axios.post(query ? `${url}?${query}` : url, undefined, { headers })
    );
  };

  return {
    createManagedDomain: useMutation<void, Error, PrefixAndApex>({
      mutationFn: createManagedDomain,
    }),
  };
};
