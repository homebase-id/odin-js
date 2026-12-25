import { useQuery } from '@tanstack/react-query';
import { fetchInvitationCodeRules } from '../../helpers/invitationCode';

export const useConfiguration = () =>
  useQuery({
    queryKey: ['configuration'],
    queryFn: fetchInvitationCodeRules,
    // Short: whether a code is needed can change under an open page. Long enough for one page's components to share it
    staleTime: 1000 * 10,
  });
