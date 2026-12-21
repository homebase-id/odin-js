import { describe, expect, it } from 'vitest';
import {
  Book,
  Bluesky,
  Facebook,
  Github,
  Globe,
  Instagram,
  Linkedin,
  Mastodon,
  Pinterest,
  Reddit,
  Spotify,
  Telegram,
  Threads,
  Tiktok,
  Twitch,
  Twitter,
  Whatsapp,
  Youtube,
} from '@homebase-id/common-app/icons';
import { brandIcon, LINK_ICONS, linkGlyph, linkMark, linkThumb } from './linkMark';
import type { CardLink } from '../useCardData';

const link = (target: string, extra: Partial<CardLink> = {}): CardLink => ({
  id: '1',
  text: 'A link',
  target,
  ...extra,
});
const thumb = { src: 'data:image/png;base64,iVBORw0KGgo=' };

describe('brand icon by host', () => {
  it.each([
    ['https://x.com/frodo', Twitter],
    ['https://twitter.com/frodo', Twitter],
    ['https://github.com/frodo', Github],
    ['https://www.youtube.com/@frodo', Youtube],
    ['https://m.youtube.com/watch?v=1', Youtube],
    ['https://youtu.be/abc', Youtube],
    ['https://instagram.com/frodo', Instagram],
    ['https://www.linkedin.com/in/frodo', Linkedin],
    ['https://www.tiktok.com/@frodo', Tiktok],
    ['https://facebook.com/frodo', Facebook],
    ['https://old.reddit.com/u/frodo', Reddit],
    ['https://wa.me/123', Whatsapp],
    ['https://open.spotify.com/artist/1', Spotify],
    ['https://bsky.app/profile/frodo', Bluesky],
    ['https://www.twitch.tv/frodo', Twitch],
    ['https://t.me/frodo', Telegram],
    ['https://www.threads.net/@frodo', Threads],
    ['https://pinterest.com/frodo', Pinterest],
    ['https://mastodon.social/@frodo', Mastodon],
    ['https://mstdn.jp/@frodo', Mastodon],
    ['HTTPS://GITHUB.COM/frodo', Github],
  ])('%s', (target, icon) => {
    expect(brandIcon(target)).toBe(icon);
  });

  it('knows no other host, and matches whole labels only', () => {
    for (const target of [
      'https://shire.example/weekly',
      'https://notgithub.com/frodo',
      'https://github.com.evil.example/frodo',
      'https://mastodonics.example',
      'mailto:frodo@shire.example',
      'javascript:alert(1)',
      'not a url',
      '',
    ])
      expect(brandIcon(target)).toBeUndefined();
  });
});

describe('link style', () => {
  it('auto draws the brand glyph, else the site favicon', () => {
    expect(linkMark(link('https://github.com/frodo'))).toEqual({ kind: 'glyph', icon: Github });
    expect(linkMark(link('https://shire.example'))).toEqual({ kind: 'site' });
    expect(linkMark(link('https://shire.example', { style: 'auto' }))).toEqual({ kind: 'site' });
  });

  it('thumb draws the thumbnail, and falls back to auto without one', () => {
    expect(linkMark(link('https://github.com/frodo', { style: 'thumb', thumb }))).toEqual({
      kind: 'thumb',
      image: thumb,
    });
    expect(linkMark(link('https://github.com/frodo', { style: 'thumb' }))).toEqual({
      kind: 'glyph',
      icon: Github,
    });
  });

  it('icon draws the named icon over a brand, and an unknown name falls back to auto', () => {
    expect(linkMark(link('https://github.com/frodo', { style: 'icon', icon: 'book' }))).toEqual({
      kind: 'glyph',
      icon: Book,
    });
    for (const icon of ['nope', 'toString', '', undefined])
      expect(linkMark(link('https://shire.example', { style: 'icon', icon }))).toEqual({
        kind: 'site',
      });
  });

  it('none draws nothing, even with a thumbnail and an icon', () => {
    expect(
      linkMark(link('https://github.com/frodo', { style: 'none', icon: 'book', thumb }))
    ).toEqual({ kind: 'none' });
  });

  it('an unknown style is auto, and ignores the thumbnail and icon', () => {
    expect(linkMark(link('https://shire.example', { style: 'wide', icon: 'book', thumb }))).toEqual(
      { kind: 'site' }
    );
  });

  it('a style is read only from the link, never from the icon key alone', () => {
    expect(linkMark(link('https://shire.example', { icon: 'book' }))).toEqual({ kind: 'site' });
  });

  it('has about thirty generic icons', () => {
    expect(Object.keys(LINK_ICONS).length).toBeGreaterThanOrEqual(25);
    for (const icon of Object.values(LINK_ICONS)) expect(typeof icon).toBe('function');
  });

  it('gives glyph-only designs the globe for a site, nothing for none, and the thumbnail apart', () => {
    expect(linkGlyph(link('https://shire.example'))).toBe(Globe);
    expect(linkGlyph(link('https://shire.example', { style: 'thumb', thumb }))).toBe(Globe);
    expect(linkGlyph(link('https://shire.example', { style: 'none' }))).toBeUndefined();
    expect(linkThumb(link('https://shire.example', { style: 'thumb', thumb }))).toBe(thumb);
    expect(linkThumb(link('https://shire.example', { thumb }))).toBeUndefined();
  });
});
