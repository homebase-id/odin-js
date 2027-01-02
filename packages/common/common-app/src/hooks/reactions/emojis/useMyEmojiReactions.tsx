import { useQuery } from '@tanstack/react-query';
import { getMyReactions, ReactionContext } from '@homebase-id/js-lib/public';
import { isSignedOut } from '../../auth/isSignedOut';
import { useDotYouClientContext } from '../../auth/useDotYouClientContext';

export const useMyEmojiReactions = (context?: ReactionContext) => {
  const dotYouClient = useDotYouClientContext();
  const loggedInIdentity = dotYouClient.getLoggedInIdentity();

  const fetch = async () => {
    if (
      !context?.odinId ||
      !context?.channelId ||
      (!context?.target?.fileId && !context?.target?.globalTransitId)
    ) {
      return [];
    }
    return (await getMyReactions(dotYouClient, loggedInIdentity, context)) || [];
  };

  return {
    fetch: useQuery({
      queryKey: [
        'my-emojis',
        context?.odinId,
        context?.channelId,
        context?.target?.fileId,
        context?.target?.globalTransitId,
      ],
      queryFn: fetch,
      staleTime: 1000 * 60 * 2, // 2 minutes

      enabled:
        !isSignedOut(dotYouClient) &&
        !!context?.odinId &&
        !!context?.channelId &&
        (!!context?.target?.fileId || !!context?.target?.globalTransitId),
    }),
  };
};
