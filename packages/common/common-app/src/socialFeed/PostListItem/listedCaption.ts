import { isWithoutText, PostContent } from '@homebase-id/js-lib/public';
import { t } from '../../helpers/i18n/dictionary';

/** What a list shows as a post's text; the server writes the same words in the page (odin-core PageText.cs) */
export const listedCaption = (post: PostContent) =>
  isWithoutText(post) ? t('This old post needs to be updated. Open it to read it.') : post.caption;
