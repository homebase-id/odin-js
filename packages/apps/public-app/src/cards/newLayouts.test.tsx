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
import { plan, type Entry } from './layouts/bento/plan';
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

const LAYOUTS: LayoutId[] = ['bento', 'cover', 'pass', 'tabs', 'spine', 'mono'];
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
// BreakAtDots puts a <wbr/> after each dot of a hostname
const plain = (html: string) => html.replaceAll('<wbr/>', '');
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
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
    for (const html of both(layout, {}, empty)) expect(plain(html)).toContain('frodo.dotyou.cloud');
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
    expect(
      draw('bento', { blocks: [{ kind: 'links' }] }, false, card({ links: linkList(1) }))
    ).toMatch(/bg-\[var\(--card-accent\)\][^"]*col-span-4 row-span-2/);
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

  const link = (id: string) => ({ id, text: id, target: `https://${id}.example` });
  const item = (id: string) => ({ id, kind: 'header' as const, text: id });
  // Every row of every band adds up to its width, and no tile runs past a row's end
  const whole = (tiles: { cols: number }[], cols: number) => {
    let used = 0;
    for (const { cols: w } of tiles) {
      expect(used + w).toBeLessThanOrEqual(cols);
      used = (used + w) % cols;
    }
    expect(used).toBe(0);
  };

  it.each([
    [4, 2],
    [8, 2],
    [8, 6],
  ])('the plan leaves no hole: %i columns, %i beside the hero', (cols, room) => {
    for (let n = 0; n <= 12; n++)
      for (const feed of [false, true])
        for (const socials of [[], [1], [1, 1, 1], [2, 2], [4]])
          for (const split of [-1, 0, 2]) {
            const links = Array.from({ length: n }, (_, i) => link(`l${i}`));
            const entries: Entry[] = [...links];
            if (split >= 0 && split <= n) entries.splice(split, 0, item('h'));
            if (feed) entries.push('feed');
            for (const band of plan({ entries, hero: links[0], socials, cols, room })) {
              if (band.kind === 'row') whole(band.tiles, cols);
              if (band.kind !== 'hero') continue;
              const per = room / 2;
              if (band.tall) whole(band.beside, room);
              else
                [band.beside.slice(0, per), band.beside.slice(per)].forEach((r) => whole(r, room));
              expect(band.cols + (band.beside.length ? room : 0)).toBe(room + 2);
            }
          }
  });

  it('a header stays where it was written among the links', () => {
    const entries = [link('a'), link('b'), item('h'), link('c'), link('d')];
    const bands = plan({ entries, hero: entries[0] as never, socials: [], cols: 4, room: 2 });
    expect(bands.map((b) => b.kind)).toEqual(['hero', 'item', 'row']);
    const html = draw(
      'bento',
      {},
      false,
      card({
        links: [
          ...linkList(2),
          { id: 'h', kind: 'header', text: 'Writing' },
          ...linkList(4).slice(2),
        ] as never,
      })
    );
    expect(html.indexOf('Link number 2')).toBeLessThan(html.indexOf('Writing'));
    expect(html.indexOf('Writing')).toBeLessThan(html.indexOf('Link number 3'));
  });

  it('the page keeps the About under the name when the hero is hidden or comes later', () => {
    const later = card({
      links: [{ id: 'h', kind: 'header', text: 'Projects' }, ...linkList(2)] as never,
    });
    const html = draw('bento', {}, true, later);
    expect(html.indexOf('Ring bearer')).toBeLessThan(html.indexOf('Projects'));
    expect(draw('bento', { blocks: [{ kind: 'moments' }, { kind: 'posts' }] }, true)).toContain(
      'Ring bearer'
    );
  });

  it('a pill corner is capped on the tiles', () => {
    expect(draw('bento')).toContain('rounded-[min(var(--card-button-radius,20px),28px)]');
  });

  it('socials: glyph squares, wordmarks name them, bar is one tile', () => {
    expect(draw('bento', { socials: 'wordmark' })).toMatch(/<span>facebook<\/span>/);
    expect(draw('bento', { socials: 'bar' })).toContain('h-11 w-11');
    expect(draw('bento')).toMatch(/aria-label="facebook"[^>]*col-span-1/);
  });

  it("the owner's button colours paint the link tiles and the post dates on them", () => {
    const page = draw('bento', { buttons: { colour: '#112233', textColour: '#FFEEDD' } }, true);
    expect(page).toContain('--card-button-bg:#112233');
    expect(page).toMatch(/<time[^>]*var\(--card-button-muted,/);
  });

  it('the page closes with the posts, only when the posts block is shown', () => {
    expect(draw('bento', {}, true)).toContain('Post 2');
    expect(draw('bento', { blocks: [{ kind: 'links' }, { kind: 'moments' }] }, true)).not.toContain(
      'Post 2'
    );
  });
});

describe('cover', () => {
  it('the links are numbered cover lines, the feed among them where its block sits', () => {
    const text = words(draw('cover'));
    expect(text).toContain('01 Link number 1');
    expect(text).toContain('04 Feed');
  });

  it('twelve links: five beside the arch, the rest in columns under it', () => {
    const html = draw('cover', {}, false, card({ links: linkList(12) }));
    const [beside, more] = html.split('data-lines="more"');
    expect(beside).toContain('Link number 5');
    expect(beside).not.toContain('Link number 6');
    expect(more).toContain('Link number 12');
  });

  it('one line is set larger', () => {
    expect(
      draw('cover', { blocks: [{ kind: 'links' }] }, false, card({ links: linkList(1) }))
    ).toContain('text-[24px]');
  });

  it('no banner: the arch holds the portrait itself', () => {
    const html = draw('cover', {}, false, card({ header: undefined }));
    expect(html).toMatch(
      /rounded-t-\[75px\][^>]*>(<div[^>]*>)+<img[^>]*src="data:image\/png;base64,UFJPRklMRQ=="/
    );
  });

  it('hides the posts when their block is hidden', () => {
    for (const html of both('cover', { blocks: [{ kind: 'links' }] }))
      expect(html).not.toContain(POST);
  });

  it('text drawn on the ground sits on the text plate', () => {
    const html = draw('cover');
    for (const text of [
      'Adventurer. Ring bearer. Friend.',
      'Home from a long walk east.',
      'Link number 1',
      'Inside',
    ])
      expect(html).toMatch(
        new RegExp(`rounded-md bg-\\[color:var\\(--card-text-plate[^"]*">${text}<`)
      );
  });

  it('a header beside the arch keeps its links with it', () => {
    const links = [...linkList(4), { id: 'h', kind: 'header', text: 'Work' }, ...linkList(3)];
    const [beside, more] = draw('cover', {}, false, card({ links: links as never })).split(
      'data-lines="more"'
    );
    expect(beside).toContain('>Work<');
    expect(words(more)).not.toContain('Work');
  });

  it('with no name the Homebase ID is shown once', () => {
    const html = plain(
      draw('cover', {}, false, card({ firstName: undefined, surName: undefined }))
    );
    expect(words(html).split('frodo.dotyou.cloud').length - 1).toBe(1);
  });
});

describe('pass', () => {
  it('the profile is labelled fields, the links numbered gates', () => {
    const text = words(plain(draw('pass')));
    for (const label of ['Passenger', 'Handle', 'Elsewhere', 'Status', 'Gates'])
      expect(text).toContain(label);
    expect(text).toContain('01 Link number 1');
    expect(text).toContain('04 Feed');
  });

  it('no banner: the header is the accent with the initials', () => {
    const html = draw('pass', {}, false, card({ header: undefined }));
    expect(html).toMatch(/bg-\[var\(--card-accent\)\][^"]*">FB</);
  });

  it('the barcode is hidden from screen readers', () => {
    expect(draw('pass')).toMatch(/<i aria-hidden="true"[^>]*repeating-linear-gradient/);
  });

  it('hides the posts when their block is hidden', () => {
    for (const html of both('pass', { blocks: [{ kind: 'links' }] }))
      expect(html).not.toContain(POST);
  });

  it('no banner: the initials are those of the name shown', () => {
    const html = draw(
      'pass',
      {},
      false,
      card({ header: undefined, firstName: undefined, surName: 'Gamgee', displayName: 'Samwise' })
    );
    expect(html).toMatch(/">S<\/div>/);
  });

  it('the page tear has its mirrored mask for RTL', () => {
    const html = draw('pass', {}, true);
    expect(html).toContain('rtl:[mask:var(--tear-rtl)]');
    expect(html).toMatch(/--tear:radial-gradient\(circle at 100% 0/);
    expect(html).toMatch(/--tear-rtl:radial-gradient\(circle at 0 0/);
  });
});

describe('tabs', () => {
  it('every link is a folder tab, the feed among them, the bio in the open folder', () => {
    const text = words(plain(draw('tabs')));
    for (const label of ['Link number 1', 'Link number 2', 'Link number 3', 'Feed'])
      expect(text).toContain(label);
    expect(text).toMatch(/frodo\.dotyou\.cloud Home from a long walk east\./);
  });

  it('folder labels keep AA on their tint in every scheme and accent', () => {
    let seen = 0;
    for (const scheme of Object.values(schemes.tabs))
      for (const accent of scheme.accents) {
        const palette = { ground: scheme.ground, ink: scheme.ink, muted: scheme.muted, accent };
        for (const html of both('tabs', { palette }))
          for (const [, background, color] of html.matchAll(
            /style="background:(#[0-9a-f]{6});color:(#[0-9a-f]{6})/gi
          )) {
            seen += 1;
            expect(contrastOf(color, background), `${accent} ${background}`).toBeGreaterThanOrEqual(
              4.5
            );
          }
      }
    expect(seen).toBeGreaterThan(0);
  });

  it('no banner: the portrait sits beside the name, not over a banner', () => {
    const html = draw('tabs', {}, false, card({ header: undefined }));
    expect(html).not.toContain(HEADER);
    expect(html).not.toMatch(/class="absolute h-20 w-20/);
  });

  it('a text folder reads in its folder ink, not the ground roles', () => {
    const links = [...linkList(2), { id: 't', kind: 'text', text: 'Some words' }, ...linkList(1)];
    const html = draw('tabs', {}, false, card({ links: links as never }));
    const li = html.match(/<li[^>]*style="([^"]*)"[^>]*><p[^>]*>(?:<span[^>]*>)?Some words/);
    expect(li?.[1]).toMatch(/--card-muted:#[0-9a-f]{6}/i);
    expect(li?.[1]).toContain('--card-text-plate:transparent');
  });

  it('the name clears the corner avatar by its size, and only when there is one', () => {
    const indent = (html: string) => html.match(/padding-inline-start:(\d+)px/)?.[1];
    expect(indent(draw('tabs'))).toBe('112');
    expect(indent(draw('tabs', { portraits: [{ size: 'large' }] }))).toBe('132');
    expect(indent(draw('tabs', {}, false, card({ photo: undefined })))).toBeUndefined();
  });

  it('the page keeps one column when no thumbnails draw', () => {
    expect(draw('tabs', {}, true)).toContain('lg:grid-cols-[1fr_1.4fr]');
    expect(draw('tabs', { blocks: [{ kind: 'links' }] }, true)).not.toContain(
      'lg:grid-cols-[1fr_1.4fr]'
    );
  });

  it('hides the posts when their block is hidden', () => {
    for (const html of both('tabs', { blocks: [{ kind: 'links' }] }))
      expect(html).not.toContain(POST);
  });
});

describe('spine', () => {
  it('sizes the name by its longest line, splitting first and last names when long', () => {
    expect(draw('spine')).toContain('--letters:9.62');
    const long = draw(
      'spine',
      {},
      false,
      card({ firstName: 'Peregrin Fallohide', surName: 'Took-Brandybuck of Tuckborough' } as never)
    );
    expect(long).toContain('--letters:22.2');
    expect(long).toMatch(/<span class="block"><span[^>]*>Peregrin Fallohide/);
  });

  it('the name is capped by the spine width as well as its height', () => {
    const long = draw(
      'spine',
      {},
      false,
      card({ firstName: 'Fredrick', surName: 'Ashworth' } as never)
    );
    expect(long).toContain('--lines:1.9');
    expect(long).toContain('calc(100cqw/var(--lines))');
    expect(long).not.toMatch(/svh|sticky/);
  });

  it('the spine drops the ground plate, rings focus in its own ink and lays every glyph sideways', () => {
    const html = draw('spine');
    expect(html).toMatch(/<aside[^>]*\[--card-text-plate:transparent\]/);
    expect(html).toContain('[--card-accent:var(--card-on-accent)]');
    expect(html).toContain('[text-orientation:sideways]');
  });

  it('a wider display face counts each letter wider', () => {
    expect(draw('spine', { type: { display: 'archivo-black' } })).toContain('--letters:11.18');
  });

  it('more glyphs than the spine holds move beside the bio', () => {
    const socials = Array.from({ length: 6 }, (_, i) => ({ type: 'facebook', username: `f${i}` }));
    const html = draw('spine', {}, false, card({ socials } as never));
    expect(html).not.toContain('border-[1.5px] border-current');
    expect(html.match(/facebook\.com\/f\d/g)?.length).toBeGreaterThanOrEqual(6);
    expect(draw('spine')).toContain('border-[1.5px] border-current');
  });

  it('one link gives the posts the larger grid', () => {
    expect(draw('spine', {}, false, card({ links: linkList(1) as never }))).toContain(
      'mt-6 grid-cols-2'
    );
    expect(draw('spine')).toContain('mt-6 grid-cols-3');
  });

  it('no banner: the headline grows to anchor the column', () => {
    expect(draw('spine', {}, false, card({ header: undefined }))).toContain('text-[32px]');
  });

  it('hides the posts when their block is hidden', () => {
    for (const html of both('spine', { blocks: [{ kind: 'links' }] }))
      expect(html).not.toContain(POST);
  });
});

describe('mono', () => {
  it('the seal holds the first letter of the shown name, hidden from screen readers', () => {
    expect(draw('mono')).toMatch(/<span aria-hidden="true"[^>]*>F<\/span>/);
    const bare = card({ firstName: undefined, surName: undefined, displayName: 'Émile' } as never);
    expect(draw('mono', {}, false, bare)).toMatch(/<span aria-hidden="true"[^>]*>É<\/span>/);
  });

  it('one link sits between two ornaments; many links pair up in two columns', () => {
    const ornaments = (html: string) => html.match(/h-1\.5 w-1\.5 rotate-45/g)?.length;
    expect(ornaments(draw('mono'))).toBe(1);
    const one = card({ links: linkList(1) as never });
    expect(ornaments(draw('mono', {}, false, one))).toBe(2);
    const twelve = draw('mono', {}, false, card({ links: linkList(12) as never }));
    const list = (html: string) => html.match(/<ul class="grid ([^"]*)"/)?.[1];
    expect(list(twelve)).toContain('grid-cols-2');
    expect(list(draw('mono'))).not.toContain('grid-cols-2');
  });

  it('a header among paired links spans both columns', () => {
    const links = [...linkList(3), { id: 'h', kind: 'header', text: 'Work' }, ...linkList(4)];
    const html = draw('mono', {}, false, card({ links: links as never }));
    expect(html).toMatch(/<li class="[^"]*col-span-full[^"]*"><div[^>]*><h2[^>]*><span[^>]*>Work</);
  });

  it('only rows above the last draw a rule, in one column or two', () => {
    const rules = (html: string) => html.match(/<li class="border-b /g)?.length ?? 0;
    expect(rules(draw('mono'))).toBe(3);
    expect(rules(draw('mono', {}, false, card({ links: linkList(12) as never })))).toBe(12);
  });

  it('the seal letter is a capital, even for a Homebase ID', () => {
    const bare = card({
      firstName: undefined,
      surName: undefined,
      displayName: undefined,
    } as never);
    expect(draw('mono', {}, false, bare)).toMatch(/<span aria-hidden="true"[^>]*>F<\/span>/);
  });

  it('keeps room at the foot with the posts hidden', () => {
    for (const html of both('mono', { blocks: [{ kind: 'links' }] }))
      expect(html).toMatch(/ pb-(8|16)\b/);
  });

  it('no banner: the seal starts at the top with its margin', () => {
    const seal = (html: string) =>
      html.match(/class="relative grid flex-none place-items-center[^"]*"/)?.[0];
    expect(seal(draw('mono', {}, false, card({ header: undefined })))).toMatch(/ mt-10"$/);
    expect(seal(draw('mono'))).toContain('-mt-[72px]');
  });

  it('hides the posts when their block is hidden', () => {
    for (const html of both('mono', { blocks: [{ kind: 'links' }] }))
      expect(html).not.toContain(POST);
  });
});
