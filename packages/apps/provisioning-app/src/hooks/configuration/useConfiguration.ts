import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

const root = '/api/registration/v1';

export const useConfiguration = () => {
  const fetchConfiguration = async () => {
    const [invitationCodeNeeded, takesInvitationCodes] = await Promise.all([
      axios
        .get<boolean>(root + `/registration/is-invitation-code-needed`)
        .then((response) => response.data),
      // A server from before codes could be optional has no answer: it takes them where it needs them
      axios
        .get<boolean>(root + `/registration/takes-invitation-codes`)
        .then((response) => response.data === true)
        .catch(() => false),
    ]);

    return {
      invitationCodeNeeded,
      takesInvitationCodes: takesInvitationCodes || invitationCodeNeeded,
    };
  };

  return useQuery({
    queryKey: ['configuration'],
    queryFn: fetchConfiguration,
    staleTime: 1000 * 60 * 60 * 24, // 1 day
  });
};
