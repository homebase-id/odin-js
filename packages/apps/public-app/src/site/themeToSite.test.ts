import { describe, expect, it } from 'vitest';
import { readSite } from './siteFormat';
import { themeToSite } from './themeToSite';

const kinds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(kinds)
    : value && typeof value === 'object'
      ? [
          ...('kind' in value ? [String(value.kind)] : []),
          ...kinds((value as { blocks?: unknown }).blocks),
        ]
      : [];
const addresses = (settings: unknown) =>
  readSite(themeToSite(settings)).pages.map((p) => p.address);
const pageKinds = (settings: unknown) =>
  Object.fromEntries(
    readSite(themeToSite(settings)).pages.map((p) => [p.address, kinds(p.blocks)])
  );

const HEADER = ['box', 'row', 'photo', 'box', 'name', 'status', 'box', 'social', 'row', 'follow'];
const ORDER = ['posts', 'links', 'about', 'connections'];

describe('themeToSite', () => {
  it('turns vertical posts with tabs into a page per tab', () => {
    const site = readSite(themeToSite({ themeId: '222', tabs: 'true' }));
    expect(kinds(site.top)).toEqual([...HEADER, 'menu']);
    expect(site.home).toBe('posts');
    expect(site.pages.map((p) => p.title)).toEqual(['Posts', 'Links', 'About', 'Connections']);
    expect(pageKinds({ themeId: '222' })).toEqual({
      posts: ['row', 'channels', 'posts'],
      links: ['links'],
      about: ['bio', 'experience'],
      connections: ['connections'],
    });
    expect(site.pages[0].blocks[0]).toMatchObject({
      reverse: true,
      blocks: [
        { kind: 'channels', look: 'list', share: 'narrow' },
        { kind: 'posts', look: 'list', share: 'wide' },
      ],
    });
  });

  it('makes the header’s last box as wide as what is in it', () => {
    expect(readSite(themeToSite({ themeId: '222' })).top[1]).toMatchObject({
      blocks: [{ kind: 'photo' }, { kind: 'box' }, { kind: 'box', align: 'end', share: 'fit' }],
    });
  });

  it('gives horizontal posts a row per channel and the links in the header', () => {
    const site = readSite(themeToSite({ themeId: '333', tabs: 'true' }));
    expect(kinds(site.top)).toEqual([...HEADER, 'links', 'menu']);
    expect(site.pages[0].blocks).toEqual([{ kind: 'posts', look: 'rows' }]);
  });

  it.each(['222', '333'])('puts %s on one page without tabs', (themeId) => {
    const site = readSite(themeToSite({ themeId, tabs: 'false' }));
    expect(kinds(site.top)).not.toContain('menu');
    expect(kinds(site.pages[0].blocks)).toEqual([
      'bio',
      'experience',
      'links',
      'channels',
      'connections',
    ]);
    expect(site.pages).toHaveLength(1);
    // What the owner's settings page saves for "No"
    expect(addresses({ themeId, tabs: 'No' })).toEqual(['home']);
  });

  it('has tabs unless the owner turned them off', () => {
    expect(addresses({ themeId: '222' })).toEqual(ORDER);
  });

  it('follows a changed tab order, and still opens on posts', () => {
    const settings = { themeId: '222', tabsOrder: ['About', 'Posts', 'Connections', 'Links'] };
    expect(addresses(settings)).toEqual(['about', 'posts', 'connections', 'links']);
    expect(readSite(themeToSite(settings)).home).toBe('posts');
  });

  it('names the tabs as the caller does', () => {
    const { pages } = readSite(themeToSite({ themeId: '222' }, (tab) => `${tab}!`));
    expect(pages.map((page) => [page.address, page.title])).toContainEqual(['about', 'About!']);
  });

  it('ignores a tab order it can not use', () => {
    expect(addresses({ themeId: '222', tabsOrder: 'About' })).toEqual(ORDER);
    expect(addresses({ themeId: '222', tabsOrder: ['Links', 'Shop', 4] })).toEqual(['links']);
  });

  it('draws the cover with its headline and About text', () => {
    const leadText = [{ type: 'paragraph', children: [{ text: 'Hello' }] }];
    const site = readSite(themeToSite({ themeId: '111', tagLine: 'My headline', leadText }));
    expect(site.top).toEqual([]);
    expect(kinds(site.pages[0].blocks)).toEqual([
      'row',
      'photo',
      'box',
      'name',
      'heading',
      'text',
      'follow',
      'channels',
      'links',
    ]);
    expect(JSON.stringify(site)).toContain('My headline');
    // The text itself stays in the profile
    expect(JSON.stringify(site)).toContain('"from":"about"');
    expect(JSON.stringify(site)).not.toContain('Hello');
    expect(kinds(readSite(themeToSite({ themeId: '111' })).pages[0].blocks)).not.toContain('text');
  });

  it('draws the link page as the header with the links below', () => {
    const site = readSite(themeToSite({ themeId: '444' }));
    expect(kinds(site.top)).toEqual([...HEADER, 'links']);
    expect(site.pages[0].blocks).toMatchObject([
      { kind: 'links', look: 'buttons', columns: 1, include: ['own', 'social'] },
    ]);
  });

  it.each([undefined, null, {}, { themeId: 'x' }, { themeId: '999' }])(
    'draws the cover for %j, as the homepage does',
    (settings) => {
      expect(themeToSite(settings)).toEqual(themeToSite({ themeId: '111' }));
    }
  );

  it('writes only what the format knows', () => {
    for (const settings of [
      { themeId: '222' },
      { themeId: '222', tabs: 'false' },
      { themeId: '333' },
      { themeId: '444' },
      { themeId: '111', tagLine: 'a', leadText: 'b' },
    ]) {
      const json = themeToSite(settings);
      expect(readSite(json)).toMatchObject(json);
    }
  });
});
