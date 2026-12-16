import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardPage } from './CardPage';
import { toCardData, type AppData } from './toCardData';
import { BACKGROUNDS, SOCIALS, type LayoutId } from './CardDesign';
import { contrastOf, onAccent } from './colour';
import specsRaw from './__fixtures__/design-specs.json?raw';
import schemesRaw from './__fixtures__/scheme-palettes.json?raw';

/*
 * The layouts built round a banner of their own: every option their spec declares changes the card and the page,
 * and each holds with no banner, one link, twelve links and a very long name.
 */

const Icon = () => null;
vi.mock('@homebase-id/common-app', () => ({
  HOME_ROOT_PATH: '/home/',
  t: (text: string, ...args: unknown[]) =>
    args.reduce<string>((out, arg, i) => out.replace(`{${i}}`, String(arg)), text),
  toSocialLink: ({ type, username }: { type: string; username: string }) => ({
    type,
    link: `https://${type}.com/${username}`,
    children: username,
    icon: Icon,
  }),
  useDotYouClientContext: () => ({
    isOwner: () => false,
    isAuthenticated: () => false,
    getLoggedInIdentity: () => 'visitor.dotyou.cloud',
  }),
}));
vi.mock('./parts/SignIn', () => ({ CardSignIn: () => <button type="button">Sign in</button> }));

const LAYOUTS: LayoutId[] = ['bento'];
const specs = JSON.parse(specsRaw).specs as Record<string, { options: string[] }>;
const schemes = JSON.parse(schemesRaw) as Record<
  string,
  Record<string, { ground: string; ink: string; muted: string; accents: string[] }>
>;

const PHOTO = 'data:image/png;base64,UFJPRklMRQ==';
const HEADER = 'data:image/png;base64,SEVBREVS';
const POST = 'data:image/png;base64,UE9TVA==';
const linkList = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `l${i}`,
    text: `Link number ${i + 1}`,
    target: `https://site${i}.example/page`,
  }));
const app: AppData = {
  odinId: 'frodo.dotyou.cloud',
  firstName: 'Frodo',
  surName: 'Baggins',
  headline: 'Adventurer. Ring bearer. Friend.',
  bio: 'Home from a long walk east.',
  photo: { src: PHOTO },
  header: { src: HEADER },
  links: linkList(3),
  socials: [
    { type: 'facebook', username: 'frodo' },
    { type: 'linkedin', username: 'frodo' },
  ],
  posts: [0, 1, 2].map((i) => ({
    id: `p${i}`,
    href: `/posts/${i}`,
    date: 1_700_000_000_000 - i * 86_400_000,
    title: `Post ${i}`,
    image: { src: POST },
  })),
};
const card = (data: Partial<AppData> = {}) => toCardData({ ...app, ...data }, () => undefined);

const draw = (layout: LayoutId, overrides: unknown = {}, wide = false, data = card()) => {
  const design = applyOverrides(CARD_PRESETS[layout], overrides);
  return renderToStaticMarkup(
    <MemoryRouter>
      {wide ? (
        <CardPage design={design} data={data} />
      ) : (
        <HomebaseCard design={design} data={data} />
      )}
    </MemoryRouter>
  );
};
const both = (layout: LayoutId, overrides: unknown = {}, data = card()) =>
  [false, true].map((wide) => draw(layout, overrides, wide, data));

// Each declared option, two values that must draw differently
const OPTIONS: Record<string, [unknown, unknown]> = {
  COLOURS: [{ palette: { ground: '#112233', ink: '#F0F0F0' } }, {}],
  ACCENT: [{ palette: { accent: '#ABCDEF' } }, {}],
  DISPLAY_FONT: [{ type: { display: 'caveat' } }, { type: { display: 'newsreader' } }],
  TEXT_FONT: [{ type: { text: 'caveat' } }, { type: { text: 'newsreader' } }],
  BACKGROUND: [{ background: 'dots' }, { background: 'none' }],
  PORTRAIT_SHAPE: [{ portraits: [{ shape: 'square' }] }, { portraits: [{ shape: 'ellipse' }] }],
  PORTRAIT_SIZE: [{ portraits: [{ size: 'small' }] }, { portraits: [{ size: 'large' }] }],
  SOCIALS_STYLE: [{ socials: 'handles' }, { socials: 'glyphs' }],
  BLOCK_ORDER: [
    { blocks: [{ kind: 'moments' }, { kind: 'links' }] },
    { blocks: [{ kind: 'links' }, { kind: 'moments' }] },
  ],
  BLOCK_STYLE: [
    { blocks: [{ kind: 'links', presentation: 'row' }] },
    { blocks: [{ kind: 'links', presentation: 'label' }] },
  ],
  BUTTON_FILL: [{ buttons: { fill: 'outline' } }, { buttons: { fill: 'glass' } }],
  BUTTON_CORNERS: [{ buttons: { corners: 'square' } }, { buttons: { corners: 'pill' } }],
  BUTTON_SHADOW: [{ buttons: { shadow: 'hard' } }, { buttons: { shadow: 'none' } }],
  HEADER_SOURCE: [{ header: { source: 'photo' } }, { header: { source: 'header' } }],
  HEADER_LAYOUT: [{ header: { layout: 'hero' } }, { header: { layout: 'banner' } }],
};

describe.each(LAYOUTS)('%s', (layout) => {
  const declared = specs[layout].options;

  it('declares the options it draws, and none it ignores', () => {
    for (const [option, [a, b]] of Object.entries(OPTIONS)) {
      const second = both(layout, b);
      const differs = both(layout, a).some((html, i) => html !== second[i]);
      expect(differs, option).toBe(declared.includes(option));
    }
  });

  it('every background and socials style renders on card and page', () => {
    const samples: Record<string, unknown>[] = [
      ...BACKGROUNDS.map((background) => ({ background })),
      {
        background: 'gradient',
        backdrop: { from: '#112233', to: '#445566', noise: true, animate: true },
      },
      { background: 'photo', backdrop: { source: 'header', dim: 'strong' } },
      { background: 'wallpaper', backdrop: { id: 'pool' } },
      ...SOCIALS.map((socials) => ({ socials })),
    ];
    for (const sample of samples)
      for (const html of both(layout, sample)) {
        expect(html, JSON.stringify(sample)).toContain('Link number 1');
        expect(html).toContain(
          sample.socials === 'handles' ? '@frodo' : 'https://facebook.com/frodo'
        );
      }
    expect(draw(layout, samples.at(-SOCIALS.length - 3))).toContain('card-drift');
    expect(draw(layout, { socials: 'handles' })).toContain('@frodo');
  });

  it('honours hidden fields and an empty card', () => {
    const empty = card({
      firstName: undefined,
      surName: undefined,
      headline: undefined,
      bio: undefined,
      links: [],
      socials: [],
      posts: [],
      photo: undefined,
      header: undefined,
    });
    for (const html of both(layout, {}, empty)) expect(html).toContain('frodo.dotyou.cloud');
    for (const html of both(layout, { blocks: [{ kind: 'moments' }] }))
      expect(html).not.toContain('Link number 1');
  });

  it('no banner: draws no banner image and still the name', () => {
    for (const html of both(layout, {}, card({ header: undefined }))) {
      expect(html).not.toContain(HEADER);
      expect(html).toContain('Baggins');
    }
  });

  it('one and twelve links: every link drawn once, in order', () => {
    for (const n of [1, 12])
      for (const html of both(layout, {}, card({ links: linkList(n) }))) {
        const at = linkList(n).map((l) => html.indexOf(`>${l.text}<`));
        expect(
          at.every((i) => i > -1),
          `${n}`
        ).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
      }
  });

  it('a very long name is drawn whole, for screen readers, and clamped', () => {
    const long = card({
      firstName: 'Peregrin Fallohide',
      surName: 'Took-Brandybuck of Tuckborough',
    });
    for (const html of both(layout, {}, long)) {
      expect(html).toContain('Took-Brandybuck of Tuckborough');
      expect(html).toContain('line-clamp');
    }
  });

  it('keeps every drawn animation still under reduced motion', () => {
    for (const html of both(layout))
      for (const cls of html.match(/class="[^"]*\btransition[^"]*"/g) ?? [])
        expect(cls).toContain('motion-reduce:transition-none');
  });

  it('text on the accent keeps AA in every scheme and accent', () => {
    for (const scheme of Object.values(schemes[layout]))
      for (const accent of scheme.accents) {
        const palette = {
          ...CARD_PRESETS[layout].palette,
          ground: scheme.ground,
          ink: scheme.ink,
          accent,
        };
        expect(
          contrastOf(onAccent(palette), accent),
          `${scheme.ground} ${accent}`
        ).toBeGreaterThanOrEqual(4.5);
      }
  });

  it('the preset palette reads: ink and muted AA on the ground, accent 3:1', () => {
    const { ground, ink, muted, accent, surface, surfaceInk } = CARD_PRESETS[layout].palette;
    expect(contrastOf(ink, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOf(muted, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOf(surfaceInk, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOf(accent, ground)).toBeGreaterThanOrEqual(3);
  });

  it('loads nothing remote', () => {
    for (const html of both(layout))
      expect(html).not.toMatch(
        /(src|href)="https?:\/\/(?!(site\d+\.example|facebook\.com|linkedin\.com))/
      );
  });
});

describe('bento', () => {
  it('the first link is the accent tile, two by two; alone it spans the row', () => {
    const html = draw('bento');
    expect(html).toMatch(
      /bg-\[var\(--card-accent\)\][^"]*col-span-2 row-span-2[^>]*>.{0,200}Link number 1/
    );
    expect(draw('bento', {}, false, card({ links: linkList(1) }))).toMatch(
      /bg-\[var\(--card-accent\)\][^"]*col-span-4 row-span-2/
    );
  });

  it('no banner widens the name tile and grows the photo', () => {
    const html = draw('bento', {}, false, card({ header: undefined }));
    expect(html).toContain('col-span-4 row-span-2');
    expect(html).toContain('h-16 w-16');
  });

  it('a long name steps down to 18px and keeps its full name as the tile label', () => {
    const html = draw(
      'bento',
      {},
      false,
      card({ firstName: 'Peregrin Fallohide', surName: 'Took-Brandybuck of Tuckborough' })
    );
    expect(html).toContain('text-[18px]');
    expect(html).toContain('title="Peregrin Fallohide Took-Brandybuck of Tuckborough"');
  });

  // Dense flow fills the gaps a tall tile leaves; the areas have to add up to whole rows for none to stay
  it.each([0, 1, 2, 3, 4, 12])('%i links fill whole rows, on card and page', (n) => {
    for (const socials of [0, 1, 2, 3])
      for (const style of SOCIALS)
        for (const wide of [false, true]) {
          const html = draw(
            'bento',
            { socials: style },
            wide,
            card({
              links: linkList(n),
              socials: ['facebook', 'linkedin', 'github']
                .slice(0, socials)
                .map((type) => ({ type, username: 'frodo' })),
            })
          );
          const area = [...html.matchAll(/class="[^"]*\bcol-span-(\d)(?: row-span-(\d))?/g)]
            .map(([, cols, rows = '1']) => +cols * +rows)
            .reduce((sum, a) => sum + a, 0);
          expect(area % (wide ? 8 : 4), `${n} links, ${socials} ${style}, wide ${wide}`).toBe(0);
        }
  });

  it('socials: glyph squares in pairs, an odd one wide; wordmark names them; bar and handles take a row', () => {
    const three = card({
      socials: ['facebook', 'linkedin', 'github'].map((type) => ({ type, username: 'frodo' })),
    });
    expect(
      draw('bento', {}, false, three)
        .match(/aria-label="(facebook|linkedin|github)"[^>]*col-span-(\d)/g)
        ?.map((m) => m.slice(-1))
    ).toEqual(['1', '1', '2']);
    expect(draw('bento', { socials: 'wordmark' })).toMatch(/<span>facebook<\/span>/);
    expect(draw('bento', { socials: 'bar' })).toContain('h-11 w-11');
  });

  it('the page closes with the posts, only when the posts block is shown', () => {
    expect(draw('bento', {}, true)).toContain('Post 2');
    expect(draw('bento', { blocks: [{ kind: 'links' }, { kind: 'moments' }] }, true)).not.toContain(
      'Post 2'
    );
  });
});
