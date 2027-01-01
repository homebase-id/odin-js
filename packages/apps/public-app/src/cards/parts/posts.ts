import {
  useChannels,
  useDotYouClientContext,
  HOME_ROOT_PATH,
  listedCaption,
} from '@homebase-id/common-app';
import {
  Article,
  BlogConfig,
  getChannelDrive,
  POST_LINKS_PAYLOAD_KEY,
  PostContent,
} from '@homebase-id/js-lib/public';
import { HomebaseFile } from '@homebase-id/js-lib/core';
import { stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import type { CardData, CardImage, CardPhoto, CardPost } from '../useCardData';

type Post = HomebaseFile<PostContent>;

export const POSTS_HREF = `${HOME_ROOT_PATH}posts/${BlogConfig.PublicChannelSlug}`;

// A card is handed at most this many posts; fewer means the count is the whole archive
export const LOADED_POSTS = 12;

export const usePostHref = () => {
  const client = useDotYouClientContext();
  const { data: channels } = useChannels({
    isAuthenticated: client.isAuthenticated(),
    isOwner: client.isOwner(),
  });
  return (post: Post) => {
    const content = post.fileMetadata.appData.content;
    const channel = channels?.find((c) =>
      stringGuidsEqual(c.fileMetadata.appData.uniqueId, content.channelId)
    );
    const slug = channel?.fileMetadata.appData.content.slug ?? BlogConfig.PublicChannelSlug;
    return `${HOME_ROOT_PATH}posts/${slug}/${content.slug ?? content.id}`;
  };
};

export const postImage = (post: Post): CardImage | undefined => {
  const content = post.fileMetadata.appData.content;
  const primaryMediaFile = content.primaryMediaFile;
  // Media posts carry a mime type ("image/jpeg"); an article's hero is saved as plain "image"
  if (
    !primaryMediaFile ||
    primaryMediaFile.fileKey === POST_LINKS_PAYLOAD_KEY ||
    !/^(image|video)(\/|$)/.test(primaryMediaFile.type)
  )
    return undefined;
  return {
    fileId: primaryMediaFile.fileId ?? post.fileId,
    fileKey: primaryMediaFile.fileKey,
    lastModified: post.fileMetadata.updated,
    previewThumbnail: post.fileMetadata.appData.previewThumbnail,
    targetDrive: getChannelDrive(content.channelId),
    probablyEncrypted: post.fileMetadata.isEncrypted,
  };
};

export const postDate = (post: CardPost) => new Date(post.date);

const THIS_YEAR = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const OTHER_YEAR = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatPostDate = (date: Date) =>
  (date.getFullYear() === new Date().getFullYear() ? THIS_YEAR : OTHER_YEAR).format(date);

export const cardPost = (post: Post, href: string): CardPost => {
  const content = post.fileMetadata.appData.content;
  // Only articles carry a summary and a reading time
  const article = content.type === 'Article' ? (content as Article) : undefined;
  return {
    id: post.fileId,
    href,
    date: post.fileMetadata.appData.userDate ?? post.fileMetadata.created,
    title: listedCaption(content),
    excerpt: article?.abstract,
    minutes: article?.readingTimeStats?.minutes,
    image: postImage(post),
  };
};

export const imagePosts = (data: CardData, count: number) =>
  data.posts
    .filter((post): post is CardPost & { image: CardPhoto } => !!post.image)
    .slice(0, count);
