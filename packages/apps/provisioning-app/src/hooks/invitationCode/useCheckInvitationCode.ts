import { useQuery } from '@tanstack/react-query';
import { useConfiguration } from '../configuration/useConfiguration';
import { isValidInvitationCode } from '../../helpers/invitationCode';

export const useCheckInvitationCode = (code?: string) => {
  const { data: config } = useConfiguration();
  const takesInvitationCodes = config?.takesInvitationCodes;

  return {
    checkInvitationCode: useQuery({
      queryKey: ['invitation-code', takesInvitationCodes, code],
      queryFn: async () => {
        if (!takesInvitationCodes) return true;
        return !!code && (await isValidInvitationCode(code));
      },
      enabled: takesInvitationCodes !== undefined,
      retry: 1,
      gcTime: Infinity,
      staleTime: 1000 * 60 * 60, // 1 hour
    }),
  };
};
