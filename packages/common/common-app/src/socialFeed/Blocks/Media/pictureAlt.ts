import { isWithoutText, PostContent } from '@homebase-id/js-lib/public';

const MAX_LENGTH = 120;

/** What describes a post's picture: its caption when that is short, else nothing, which marks it as decoration */
export const pictureAlt = (post: PostContent) => {
  const caption = isWithoutText(post) ? '' : (post.caption ?? '').replace(/\s+/g, ' ').trim();
  return caption.length <= MAX_LENGTH ? caption : '';
};
