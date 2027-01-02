import { PostComposer } from '@homebase-id/common-app';
import { HomebaseFile } from '@homebase-id/js-lib/core';
import { ChannelDefinition } from '@homebase-id/js-lib/public';

export const ChannelPostComposer = ({ channel }: { channel: HomebaseFile<ChannelDefinition> }) => (
  <div className="mb-8 max-w-xl">
    <PostComposer
      forcedChannel={channel || undefined}
      className="border-outline-variant bg-background mb-2 w-full rounded-md p-4 shadow-sm lg:border"
    />
  </div>
);
