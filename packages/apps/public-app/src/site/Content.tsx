import type { FC } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import {
  Book,
  Cake,
  Calendar,
  Camera,
  Check,
  Clock,
  Coffee,
  Envelope,
  Gift,
  Globe,
  Heart,
  House,
  type IconProps,
  MapPin,
  Music,
  Persons,
  Phone,
  Question,
  Shop,
  Star,
  Sun,
} from '@homebase-id/common-app/icons';
import NavPills from '../components/ui/Submenu/NavPills';
import type { IconName, LeafBlock, Level, Size } from './siteFormat';
import { PageLink } from './PageLink';
import { Markdown, RichText } from './RichText';
import { useRank, useSite } from './SiteContext';
import { SitePicture } from './SitePicture';
import { useHasPicture } from './sitePictures';
import { buttonLook, FOCUS, HEADING_CLASS, HEADING_SIZES, radius, TEXT_SIZES } from './siteLook';

export type Leaf<K extends LeafBlock['kind']> = { block: Extract<LeafBlock, { kind: K }> };

const SIZE_OF_LEVEL: Record<Level, Size> = { title: 'huge', section: 'large', small: 'small' };

export const HeadingView = ({ block }: Leaf<'heading'>) => {
  const Tag = `h${useRank(block)}` as const;
  return (
    <Tag className={`${HEADING_CLASS} ${HEADING_SIZES[block.size ?? SIZE_OF_LEVEL[block.level]]}`}>
      {block.text}
    </Tag>
  );
};

export const TextView = ({ block }: Leaf<'text'>) => {
  const rank = useRank(block);
  const className = `text-pretty ${TEXT_SIZES[block.size]} ${block.quiet ? 'text-muted-foreground' : ''}`;
  return block.markdown ? (
    <Markdown markdown={block.markdown} rank={rank} className={className} />
  ) : (
    <RichText body={block.richText ?? ''} rank={rank} className={className} />
  );
};

const SHAPES = {
  original: '',
  square: 'aspect-square',
  wide: 'aspect-video',
  tall: 'aspect-[3/4]',
};
export const PictureView = ({ block }: Leaf<'picture'>) => {
  if (!useHasPicture()(block.picture)) return null;
  return (
    <div
      style={{ borderRadius: radius(block.corners) }}
      className={`relative w-full overflow-clip ${SHAPES[block.shape]}`}
    >
      <SitePicture
        name={block.picture}
        alt={block.description}
        fit={block.shape === 'original' ? undefined : 'cover'}
        className={block.shape === 'original' ? 'w-full' : 'absolute! inset-0 h-full w-full'}
      />
    </div>
  );
};

export const ButtonView = ({ block }: Leaf<'button'>) => (
  <PageLink
    link={block.link}
    {...buttonLook(useSite().site.style, block.outlined, 'justify-center max-sm:w-full')}
  >
    {block.label}
  </PageLink>
);

const ICONS: Record<IconName, FC<IconProps>> = {
  book: Book,
  cake: Cake,
  calendar: Calendar,
  camera: Camera,
  check: Check,
  clock: Clock,
  coffee: Coffee,
  gift: Gift,
  globe: Globe,
  heart: Heart,
  home: House,
  mail: Envelope,
  music: Music,
  people: Persons,
  phone: Phone,
  place: MapPin,
  question: Question,
  shop: Shop,
  star: Star,
  sun: Sun,
};
export const IconView = ({ block }: Leaf<'icon'>) => {
  const Icon = ICONS[block.name];
  return (
    <span
      aria-hidden
      className="bg-primary/10 text-primary flex h-12 w-12 items-center justify-center rounded-full"
    >
      <Icon className="h-5 w-5" />
    </span>
  );
};

export const MenuView = ({ block }: Leaf<'menu'>) => {
  const { site, address, hrefOf } = useSite();
  const navigate = useNavigate();
  if (site.pages.length < 2) return null;
  return (
    <nav aria-label={t('Pages')} className="-mx-5 max-w-[100vw] overflow-x-auto px-5 py-1">
      {block.look === 'pills' ? (
        <NavPills
          items={site.pages.map((page) => ({
            key: page.address,
            title: page.title,
            isActive: page.address === address,
            href: hrefOf(page.address),
          }))}
          onChange={(key) => navigate(hrefOf(key), { preventScrollReset: true })}
          disallowWrap={true}
        />
      ) : (
        <ul className="flex gap-6">
          {site.pages.map((page) => (
            <li key={page.address}>
              <Link
                to={hrefOf(page.address)}
                aria-current={page.address === address ? 'page' : undefined}
                className={`block whitespace-nowrap border-b-2 py-2 font-medium transition-colors ${
                  page.address === address
                    ? 'border-current'
                    : 'text-muted-foreground hover:text-foreground border-transparent'
                } ${FOCUS}`}
              >
                {page.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
};
