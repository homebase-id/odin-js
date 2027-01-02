import { onDemand } from '@homebase-id/common-app';
import { HomebaseFile } from '@homebase-id/js-lib/core';
import { ChannelDefinition } from '@homebase-id/js-lib/public';
import { useCheckWriteAccessOnChannel } from './useCheckWriteAccessOnChannel';

const ChannelPostComposer = onDemand(
  async () => (await import('./ChannelPostComposer')).ChannelPostComposer
);

export const PublicPostComposer = ({
  activeChannel,
}: {
  activeChannel: HomebaseFile<ChannelDefinition>;
}) => {
  const hasWriteAccess = useCheckWriteAccessOnChannel({ activeChannel });
  return hasWriteAccess ? <ChannelPostComposer channel={activeChannel} /> : null;
};
