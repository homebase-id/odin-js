import type { FC } from 'react';
import {
  Article,
  Bluesky,
  Book,
  Bookmark,
  Briefcase,
  Calendar,
  Camera,
  ChatBubble,
  Clock,
  Code,
  Coffee,
  Download,
  Envelope,
  Facebook,
  File,
  Gamepad,
  Gift,
  Github,
  Globe,
  Heart,
  House,
  ImageIcon,
  Instagram,
  Link,
  Linkedin,
  MapPin,
  Mastodon,
  Music,
  Person,
  Phone,
  Pinterest,
  Podcast,
  Reddit,
  Shop,
  Spotify,
  Star,
  Telegram,
  Threads,
  Tiktok,
  Twitch,
  Twitter,
  Video,
  Wallet,
  Whatsapp,
  Youtube,
  type IconProps,
} from '@homebase-id/common-app/icons';
import type { CardLink, CardPhoto } from '../useCardData';

/*
 * A link's look, from three keys on the link attribute (the app sends the same on its payload links):
 *   link_style  "auto" (default) | "thumb" | "icon" | "none"
 *   link_icon   a LINK_ICONS name, drawn when the style is "icon"
 *   link_thumb  { fileId, key } of an image on the profile drive, drawn when the style is "thumb"
 * auto draws the site's brand glyph when BRAND_HOSTS knows its host, else the site's own favicon.
 * An unknown style, an unknown icon or a missing thumbnail is drawn as auto.
 */
export const LINK_ICONS: Record<string, FC<IconProps>> = {
  globe: Globe,
  link: Link,
  mail: Envelope,
  phone: Phone,
  chat: ChatBubble,
  calendar: Calendar,
  clock: Clock,
  'map-pin': MapPin,
  home: House,
  person: Person,
  briefcase: Briefcase,
  shop: Shop,
  wallet: Wallet,
  gift: Gift,
  heart: Heart,
  star: Star,
  music: Music,
  podcast: Podcast,
  video: Video,
  camera: Camera,
  image: ImageIcon,
  book: Book,
  newspaper: Article,
  document: File,
  download: Download,
  code: Code,
  game: Gamepad,
  coffee: Coffee,
  bookmark: Bookmark,
};

const BRAND_HOSTS: Record<string, FC<IconProps>> = {
  'x.com': Twitter,
  'twitter.com': Twitter,
  'github.com': Github,
  'youtube.com': Youtube,
  'youtu.be': Youtube,
  'instagram.com': Instagram,
  'linkedin.com': Linkedin,
  'tiktok.com': Tiktok,
  'facebook.com': Facebook,
  'reddit.com': Reddit,
  'wa.me': Whatsapp,
  'whatsapp.com': Whatsapp,
  'spotify.com': Spotify,
  'bsky.app': Bluesky,
  'twitch.tv': Twitch,
  't.me': Telegram,
  'telegram.me': Telegram,
  'threads.net': Threads,
  'threads.com': Threads,
  'pinterest.com': Pinterest,
  'pin.it': Pinterest,
};

export const isScriptLink = (target: string) => /^\s*(javascript|data|vbscript):/i.test(target);

const httpHost = (target: string) => {
  try {
    const { protocol, hostname } = new URL(target);
    return protocol === 'http:' || protocol === 'https:' ? hostname.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
};

// Mastodon servers are many; the common ones carry the name in a label (mastodon.social, mstdn.jp)
export const brandIcon = (target: string): FC<IconProps> | undefined => {
  const host = httpHost(target);
  if (!host) return undefined;
  const known = Object.keys(BRAND_HOSTS).find((h) => host === h || host.endsWith(`.${h}`));
  if (known) return BRAND_HOSTS[known];
  return host.split('.').some((label) => label === 'mastodon' || label === 'mstdn')
    ? Mastodon
    : undefined;
};

export type LinkMark =
  | { kind: 'none' }
  | { kind: 'thumb'; image: CardPhoto }
  | { kind: 'glyph'; icon: FC<IconProps> }
  | { kind: 'site' };

export const linkMark = (link: CardLink): LinkMark => {
  if (link.style === 'none') return { kind: 'none' };
  if (link.style === 'thumb' && link.thumb) return { kind: 'thumb', image: link.thumb };
  const chosen =
    link.style === 'icon' && link.icon && Object.hasOwn(LINK_ICONS, link.icon)
      ? LINK_ICONS[link.icon]
      : undefined;
  const icon = chosen ?? brandIcon(link.target);
  return icon ? { kind: 'glyph', icon } : { kind: 'site' };
};

export const linkThumb = (link: CardLink) => {
  const mark = linkMark(link);
  return mark.kind === 'thumb' ? mark.image : undefined;
};

// For designs that draw one glyph per link and no favicon: the site's mark is the globe
export const linkGlyph = (link: CardLink): FC<IconProps> | undefined => {
  const mark = linkMark(link);
  return mark.kind === 'none' ? undefined : mark.kind === 'glyph' ? mark.icon : Globe;
};
