import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, type CardDesign } from '../CardDesign';
import type { CardData } from '../useCardData';
import { CardImg } from './CardImg';
import { formatPostDate, imagePosts, postDate } from './posts';

// The card's posts follow its moments block, the page's its posts block
// eslint-disable-next-line react-refresh/only-export-components
export const showsPosts = (design: CardDesign, page: boolean) =>
  design.blocks.some((block) => block.kind === (page ? 'posts' : 'moments'));

export const PostThumbs = ({
  data,
  count,
  className,
  item,
}: {
  data: CardData;
  count: number;
  className: string;
  item: string;
}) => {
  const posts = imagePosts(data, count);
  if (!posts.length) return null;
  return (
    <ul className={`grid gap-2 ${className}`}>
      {posts.map((post) => {
        const date = postDate(post);
        return (
          <li key={post.id} className={item}>
            <Link
              to={post.href}
              aria-label={post.title || t('Untitled')}
              title={Number.isNaN(date.getTime()) ? undefined : formatPostDate(date)}
              className={`block h-full overflow-hidden rounded-[inherit] ${CARD_FOCUS}`}
            >
              <CardImg image={post.image} alt="" className="h-full w-full" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
};
