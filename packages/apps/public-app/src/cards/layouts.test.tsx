import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { CardData } from './useCardData';
import { applyFields, applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardSocials } from './parts/Socials';
import type { CardDesign } from './CardDesign';
import { CardBackground } from './parts/Background';
import schemePalettesRaw from './__fixtures__/scheme-palettes.json?raw';
import { CardPage } from './CardPage';
import { snapshotFilter } from './snapshotFilter';
import { resolveRequestDesign } from './resolveDesign';
import { toCardData } from './toCardData';
import renderPayloadRaw from './__fixtures__/render-payload.json?raw';
import renderPublicRaw from './__fixtures__/render-payload-public.json?raw';
import renderCircleRaw from './__fixtures__/render-payload-circle.json?raw';
import saveFieldsRaw from './__fixtures__/save-circle-card-fields.json?raw';
import saveItemsRaw from './__fixtures__/save-circle-card-items.json?raw';

type Scheme = { ground: string; ink: string; muted: string; accents: string[] };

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

// the sign-in button reads window, which the node test environment does not have
vi.mock('./parts/SignIn', () => ({ CardSignIn: () => <button type="button">Sign in</button> }));

const data = {
  odinId: 'frodo.dotyou.cloud',
  firstName: 'Frodo',
  links: [{ id: 'l1', text: 'Shire Weekly', target: 'https://shire.example/weekly' }],
  socials: ['twitter', 'github', 'linkedin', 'facebook', 'instagram'].map((type) => ({
    type,
    link: `https://${type}.com/frodo`,
    children: 'frodo',
    icon: Icon,
  })),
  posts: [{ id: 'p1', href: '/posts/p1', date: 1, title: 'Hello' }],
} as unknown as CardData;

const render = (layout: keyof typeof CARD_PRESETS, overrides: unknown) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <HomebaseCard design={applyOverrides(CARD_PRESETS[layout], overrides)} data={data} />
    </MemoryRouter>
  );

const order = (html: string) => ({
  links: html.indexOf('Shire Weekly'),
  moments: html.indexOf('Feed'),
});

const LINKS_FIRST = {
  blocks: [{ kind: 'posts' }, { kind: 'links' }, { kind: 'moments' }],
};
const MOMENTS_FIRST = {
  blocks: [{ kind: 'moments' }, { kind: 'links' }],
};

describe('section order override', () => {
  it.each(['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const)(
    '%s card follows the order of the blocks override',
    (layout) => {
      const linksFirst = order(render(layout, LINKS_FIRST));
      const momentsFirst = order(render(layout, MOMENTS_FIRST));
      expect(linksFirst.links).toBeGreaterThan(-1);
      expect(linksFirst.moments).toBeGreaterThan(-1);
      expect(linksFirst.links).toBeLessThan(linksFirst.moments);
      expect(momentsFirst.moments).toBeLessThan(momentsFirst.links);
    }
  );
});

describe('fields override on the site card', () => {
  // The app writes dashed ids (the shared golden); the site reads attribute ids dashless
  const id = (n: number) => `bbbbbbbb00004000800000000000000${n}`;
  const site = {
    odinId: 'frodo.dotyou.cloud',
    firstName: 'Samwise',
    displayName: 'Samwise Gamgee',
    headline: 'Ring bearer',
    links: [
      { id: id(3), text: 'Shire Weekly', target: 'https://shire.example/weekly' },
      { id: id(4), text: 'Bree Times', target: 'https://bree.example/times' },
    ],
    socials: ['twitter', 'github'].map((type, i) => ({
      id: id(5 + i),
      type,
      link: `https://${type}.com/frodo`,
      children: 'frodo',
      icon: Icon,
    })),
    posts: [{ id: 'p1', href: '/posts/p1', date: 1, title: 'Second breakfast' }],
  } as unknown as CardData;
  const saved = JSON.parse(saveFieldsRaw).data.overrides;
  const overrides = { ...saved, fields: { ...saved.fields, hiddenSections: ['posts'] } };
  const shown = applyFields(site, overrides, {
    name: id(1),
    statuses: [
      { id: id(2), status: 'Ring bearer' },
      { id: id(7), status: 'Gardener' },
    ],
  });

  it.each(['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const)(
    '%s drops hidden fields and follows the order, on the card and the wide page',
    (layout) => {
      const design = applyOverrides(CARD_PRESETS[layout], overrides);
      for (const html of [
        renderToStaticMarkup(
          <MemoryRouter>
            <HomebaseCard design={design} data={shown} />
          </MemoryRouter>
        ),
        renderToStaticMarkup(
          <MemoryRouter>
            <CardPage design={design} data={shown} />
          </MemoryRouter>
        ),
      ]) {
        expect(html).not.toContain('Samwise');
        expect(html).not.toContain('Ring bearer');
        if (layout !== 'board') expect(html).toContain('Gardener'); // board draws no headline
        expect(html).not.toContain('Second breakfast');
        expect(html.indexOf('Bree Times')).toBeGreaterThan(-1);
        expect(html.indexOf('Bree Times')).toBeLessThan(html.indexOf('Shire Weekly'));
        expect(html.indexOf('github.com')).toBeGreaterThan(-1);
        expect(html.indexOf('github.com')).toBeLessThan(html.indexOf('twitter.com'));
      }
    }
  );
});

describe('headers and text blocks on the card', () => {
  const site = {
    odinId: 'frodo.dotyou.cloud',
    firstName: 'Frodo',
    links: [
      {
        id: 'bbbbbbbb000040008000000000000003',
        text: 'Shire Weekly',
        target: 'https://shire.example/weekly',
      },
      {
        id: 'bbbbbbbb000040008000000000000004',
        text: 'Bree Times',
        target: 'https://bree.example/times',
      },
    ],
    socials: [],
    posts: [],
  } as unknown as CardData;
  const overrides = JSON.parse(saveItemsRaw).data.overrides;
  const shown = applyFields(site, overrides, {});
  const pages = (layout: keyof typeof CARD_PRESETS, data: CardData) => {
    const design = applyOverrides(CARD_PRESETS[layout], overrides);
    return [
      renderToStaticMarkup(
        <MemoryRouter>
          <HomebaseCard design={design} data={data} />
        </MemoryRouter>
      ),
      renderToStaticMarkup(
        <MemoryRouter>
          <CardPage design={design} data={data} />
        </MemoryRouter>
      ),
    ];
  };

  it.each(['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const)(
    '%s places them among the links as the order says, on the card and the wide page',
    (layout) => {
      pages(layout, shown).forEach((html, page) => {
        const header = html.indexOf('Reading');
        const text = html.indexOf('Papers I still read');
        expect(header).toBeGreaterThan(-1);
        expect(header).toBeLessThan(text);
        expect(text).toBeLessThan(html.lastIndexOf('Shire Weekly'));
        // the collage page carries the first link in its top bar only
        if (!(layout === 'collage' && page)) {
          expect(html.lastIndexOf('Bree Times')).toBeGreaterThan(header);
          expect(html.lastIndexOf('Bree Times')).toBeLessThan(text);
        }
      });
    }
  );

  it.each(['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const)(
    '%s drops a hidden item and draws markup as text',
    (layout) => {
      for (const html of pages(layout, shown)) {
        expect(html).not.toContain('Only for the Fellowship');
        expect(html).not.toContain('<b>every</b>');
        expect(html).toContain('&lt;b&gt;every&lt;/b&gt;');
      }
    }
  );

  it.each(['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const)(
    '%s draws items on a card without links',
    (layout) => {
      const itemsOnly = applyFields({ ...site, links: [] }, overrides, {});
      for (const html of pages(layout, itemsOnly)) expect(html).toContain('Reading');
    }
  );

  it('the header is a heading in the design font, the text block a paragraph', () => {
    const [html] = pages('dossier', shown);
    expect(html).toMatch(/<h2[^>]*var\(--card-display\)[^>]*uppercase[^>]*><span[^>]*>Reading</);
    expect(html).toMatch(/<p[^>]*><span[^>]*>Papers I still read/);
  });

  it('app mode draws the items the app placed in data.links', () => {
    const data = toCardData(
      {
        odinId: 'frodo.dotyou.cloud',
        links: [
          { id: 'h', kind: 'header', text: 'Reading' },
          { id: '1', text: 'Shire Weekly', target: 'https://shire.example/weekly' },
          { id: 't', kind: 'text', text: 'Papers' },
        ],
      },
      () => {}
    );
    for (const html of pages('board', data)) {
      expect(html.indexOf('Reading')).toBeLessThan(html.lastIndexOf('Shire Weekly'));
      expect(html.lastIndexOf('Shire Weekly')).toBeLessThan(html.indexOf('Papers'));
    }
  });
});

describe('socials variants', () => {
  const links = (html: string) => data.socials.filter((s) => html.includes(s.link)).length;

  it.each(['glyphs', 'bar', 'wordmark'] as const)('%s keeps every social', (variant) => {
    expect(links(renderToStaticMarkup(<CardSocials variant={variant} data={data} />))).toBe(5);
  });

  it('handles prints every handle', () => {
    const html = renderToStaticMarkup(<CardSocials variant="handles" data={data} />);
    expect(html.match(/@frodo/g)).toHaveLength(5);
  });

  it('wordmark draws a compact named tile per network, first account first', () => {
    const html = renderToStaticMarkup(<CardSocials variant="wordmark" data={data} />);
    expect(html.indexOf('twitter.com')).toBeLessThan(html.indexOf('github.com'));
    expect(html.match(/capitalize/g)).toHaveLength(5);
  });
});

describe('links design', () => {
  const html = (node: CardData, wide = false, overrides?: unknown) => {
    const design = applyOverrides(CARD_PRESETS.links, overrides);
    return renderToStaticMarkup(
      <MemoryRouter>
        {wide ? (
          <CardPage design={design} data={node} />
        ) : (
          <HomebaseCard design={design} data={node} />
        )}
      </MemoryRouter>
    );
  };
  const withLinks = (count: number, extra: Partial<CardData> = {}) =>
    ({
      ...data,
      links: Array.from({ length: count }, (_, i) => ({
        id: `l${i}`,
        text: `Link ${i}`,
        target: `https://site${i}.example/path`,
      })),
      ...extra,
    }) as CardData;

  it.each([
    ['render-payload', renderPayloadRaw],
    ['render-payload-public', renderPublicRaw],
    ['render-payload-circle', renderCircleRaw],
  ])('%s fixture renders as links on the card and the page, with no console errors', (_n, raw) => {
    const request = JSON.parse(raw);
    const onDropped = vi.fn();
    const design = resolveRequestDesign({ ...request, design: 'links' });
    expect(design.layout).toBe('links');
    const node = toCardData(request.data, onDropped, request.audience);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const wide of [false, true]) {
      const out = renderToStaticMarkup(
        <MemoryRouter>
          {wide ? (
            <CardPage design={design} data={node} />
          ) : (
            <HomebaseCard design={design} data={node} />
          )}
        </MemoryRouter>
      );
      expect(out.replaceAll('<wbr/>', '')).toContain(request.data.odinId);
      for (const social of request.data.socials ?? [])
        expect(out).toContain(`https://${social.type}.com/${social.username}`);
      for (const link of request.data.links ?? []) {
        expect(out).toContain(link.text);
        expect(out).toContain(new URL(link.target).host);
      }
    }
    expect(onDropped).not.toHaveBeenCalled();
    // useLayoutEffect in the shared name and audience parts warns on any server render
    const real = errors.mock.calls.filter(
      ([message]) => !String(message).includes('useLayoutEffect')
    );
    expect(real).toEqual([]);
    expect(warns).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('shows favicon, title and muted domain for a link', () => {
    const out = html(data);
    expect(out).toContain('src="https://shire.example/favicon.ico"');
    expect(out).toContain('Shire Weekly');
    expect(out).toContain('>shire.example<');
  });

  it('falls back to the initial letter when the favicon cannot be built', () => {
    const odd = withLinks(0, {
      links: [{ id: 'x', text: 'zebra', target: 'mailto:z@example.com' }],
    });
    const out = html(odd);
    expect(out).not.toContain('favicon.ico');
    expect(out).toContain('>Z<');
  });

  it('draws the initial letter under an http favicon so a 404 leaves a tile', () => {
    const out = html(
      withLinks(0, { links: [{ id: 's', text: 'Site', target: 'https://example.com/a' }] })
    );
    const start = out.indexOf('<a href="https://example.com/a"');
    const tile = out.slice(start, out.indexOf('</a>', start));
    expect(tile).toContain('>S<');
    expect(tile).toContain('favicon.ico');
    expect(tile.indexOf('>S<')).toBeLessThan(tile.indexOf('<img'));
  });

  it('marks every favicon img data-card-optional for the export filter', () => {
    const imgs = html(withLinks(3)).match(/<img\b[^>]*>/g) ?? [];
    const favicons = imgs.filter((img) => img.includes('favicon.ico'));
    expect(favicons).toHaveLength(3);
    for (const img of favicons) expect(img).toContain('data-card-optional');
  });

  it('holds with no links, with 12 links, and with a very long name', () => {
    expect(html(withLinks(0), true)).toContain('Frodo');
    const twelve = html(withLinks(12));
    // React 19 SSR adds a <link rel="preload"> per image, so count the img tags only
    expect(twelve.match(/<img\b[^>]*favicon\.ico/g)).toHaveLength(12);
    const long = 'Bartholomew'.repeat(12);
    expect(html(withLinks(2, { firstName: long, surName: long }), true)).toContain(long);
  });

  it('titles an unlabelled link with its site name and keeps the domain line', () => {
    const out = html(
      withLinks(0, { links: [{ id: 'u', text: '', target: 'https://www.figma.com/@frodo/work' }] })
    );
    expect(out).toContain('href="https://www.figma.com/@frodo/work"');
    expect(out).toContain('>Figma<');
    expect(out).toMatch(/dir="ltr"[^>]*>figma\.com</);
    expect(out).toContain('› @frodo');
  });

  it('drops unsafe link targets', () => {
    const out = html(
      withLinks(0, { links: [{ id: 'j', text: 'bad', target: 'javascript:alert(1)' }] })
    );
    expect(out).not.toContain('javascript:');
  });

  it('keeps right-to-left text in its own direction', () => {
    const rtl = withLinks(0, {
      firstName: 'فرودو',
      headline: 'حامل الخاتم',
      links: [{ id: 'a', text: 'نشرة الشاير', target: 'https://shire.example' }],
    });
    const out = html(rtl);
    expect(out).toMatch(/dir="auto"[^>]*>نشرة الشاير</);
    expect(out).toMatch(/dir="ltr"[^>]*>shire\.example</);
  });

  it('honours the palette and socials overrides', () => {
    const out = html(data, false, { palette: { accent: '#00FF00' }, socials: 'handles' });
    expect(out).toContain('#00FF00');
    expect(out).toContain('@frodo');
  });

  it('lists posts on the page', () => {
    expect(html(data, true)).toContain('Hello');
  });
});

describe('png export snapshot', () => {
  const node = (optional: boolean) =>
    ({
      hasAttribute: (name: string) => optional && name === 'data-card-optional',
    }) as unknown as Node;

  it('leaves optional favicons out so a failed favicon fetch cannot reject the export', () => {
    expect(snapshotFilter(node(true))).toBe(false);
    expect(snapshotFilter(node(false))).toBe(true);
    expect(snapshotFilter({ nodeType: 3 } as unknown as Node)).toBe(true);
  });
});

describe('portrait shape', () => {
  const photo = { src: 'https://img.example/frodo.jpg' };
  const withPhoto = { ...data, photo, header: photo } as CardData;
  const draw = (layout: keyof typeof CARD_PRESETS, portraits: unknown, wide = false) => {
    const design = applyOverrides(CARD_PRESETS[layout], { portraits });
    return renderToStaticMarkup(
      <MemoryRouter>
        {wide ? (
          <CardPage design={design} data={withPhoto} />
        ) : (
          <HomebaseCard design={design} data={withPhoto} />
        )}
      </MemoryRouter>
    );
  };
  const DRAWN = ['board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const;

  it.each(DRAWN)(
    '%s draws circle, square, rounded and ellipse as four different shapes',
    (layout) => {
      const outputs = (['circle', 'square', 'rounded', 'ellipse'] as const).map((shape) =>
        draw(layout, [{ shape }])
      );
      expect(new Set(outputs).size).toBe(4);
    }
  );

  it.each(DRAWN)('%s ellipse is a non-square box, so it cannot render as a circle', (layout) => {
    expect(draw(layout, [{ shape: 'ellipse' }])).toContain('aspect-[88/112]');
    expect(draw(layout, [{ shape: 'circle' }])).not.toContain(
      'absolute inset-y-0 left-1/2 aspect-[88/112]'
    );
  });

  it('rounded keeps a corner radius proportional to the box, not the circle radius', () => {
    const html = draw('board', [{ shape: 'rounded' }]);
    expect(html).toContain('rounded-[22%]');
    expect(html).not.toMatch(/overflow-hidden h-full w-full rounded-full/);
  });
});

describe('portrait size', () => {
  const photo = { src: 'https://img.example/frodo.jpg' };
  const withPhoto = { ...data, photo, header: photo } as CardData;
  const draw = (layout: keyof typeof CARD_PRESETS, size: unknown, wide: boolean) => {
    const design = applyOverrides(CARD_PRESETS[layout], {
      portraits: [{ source: 'photo', shape: 'circle', size }],
    });
    return renderToStaticMarkup(
      <MemoryRouter>
        {wide ? (
          <CardPage design={design} data={withPhoto} />
        ) : (
          <HomebaseCard design={design} data={withPhoto} />
        )}
      </MemoryRouter>
    );
  };
  const LAYOUTS = ['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'] as const;

  it.each(LAYOUTS)('%s: medium is the same as no size, small and large differ', (layout) => {
    for (const wide of [false, true]) {
      const plain = draw(layout, undefined, wide);
      expect(draw(layout, 'medium', wide)).toBe(plain);
      const small = draw(layout, 'small', wide);
      const large = draw(layout, 'large', wide);
      expect(small).not.toBe(plain);
      expect(large).not.toBe(plain);
      expect(small).not.toBe(large);
    }
  });

  // The property that actually sets the portrait size on each layout; zoom does not scale percent widths
  const SIZE_PROPERTY = {
    poster: {
      card: { small: 'padding-top:36%', large: 'padding-top:56%' },
      page: {
        small: 'min-height:calc(clamp(480px,50vw,600px) * 0.8)',
        large: 'min-height:calc(clamp(480px,50vw,600px) * 1.25)',
      },
    },
    board: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    dossier: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    links: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    collage: {
      card: { small: 'width:39.2%', large: 'width:61.25%' },
      page: { small: 'width:64%', large: 'width:100%' },
    },
    bento: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    cover: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    pass: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    tabs: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    spine: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
    mono: {
      card: { small: 'zoom:0.8', large: 'zoom:1.25' },
      page: { small: 'zoom:0.8', large: 'zoom:1.25' },
    },
  } as const;

  it.each(LAYOUTS)(
    '%s: small and large set the layout size property, medium sets neither',
    (layout) => {
      for (const wide of [false, true]) {
        const expected = SIZE_PROPERTY[layout][wide ? 'page' : 'card'];
        expect(draw(layout, 'small', wide)).toContain(expected.small);
        expect(draw(layout, 'large', wide)).toContain(expected.large);
        const medium = draw(layout, 'medium', wide);
        expect(medium).not.toContain(expected.small);
        expect(medium).not.toContain(expected.large);
      }
    }
  );

  it.each(LAYOUTS)('%s: zoom sits on a fixed-size box, not a percent-sized one', (layout) => {
    for (const wide of [false, true]) {
      for (const size of ['small', 'large']) {
        const zoomed = [
          ...draw(layout, size, wide).matchAll(/class="([^"]*)"[^>]*style="[^"]*zoom:/g),
        ];
        for (const [, className] of zoomed) expect(className).not.toMatch(/\b[hw]-full\b/);
      }
    }
  });

  it('collage scales the cut-out width too, and keeps it beside the print', () => {
    const two = (size: string, wide: boolean) => {
      const design = applyOverrides(CARD_PRESETS.collage, {
        portraits: [
          { source: 'photo', shape: 'square', size },
          { source: 'photo', shape: 'circle', size },
        ],
      });
      return renderToStaticMarkup(
        <MemoryRouter>
          {wide ? (
            <CardPage design={design} data={withPhoto} />
          ) : (
            <HomebaseCard design={design} data={withPhoto} />
          )}
        </MemoryRouter>
      );
    };
    expect(two('small', false)).toContain('width:30.4%');
    expect(two('large', false)).toContain('width:47.5%');
    expect(two('large', true)).toContain('margin-left:23.75%');
    expect(two('medium', true)).toContain('margin-left:39%');
  });
});

describe('links socials', () => {
  const links = (variant: string, socials = data.socials) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <HomebaseCard
          design={applyOverrides(CARD_PRESETS.links, { socials: variant })}
          data={{ ...data, socials } as CardData}
        />
      </MemoryRouter>
    );

  const lists = (html: string) =>
    [...html.matchAll(/<ul([^>]*)>(.*?)<\/ul>/g)].map((m) => ({ attrs: m[1], inner: m[2] }));
  const tokens = (attrs: string) => (attrs.match(/class="([^"]*)"/)?.[1] ?? '').split(' ');

  it('bar is one tonal pill around every network, glyphs is one tonal button each', () => {
    const bar = lists(links('bar'));
    const glyphs = lists(links('glyphs'));
    expect(bar).toHaveLength(1);
    expect(tokens(bar[0].attrs)).toEqual(expect.arrayContaining(['rounded-[1.25rem]', 'p-1']));
    expect(bar[0].attrs).toContain('color-mix');
    for (const s of data.socials) expect(bar[0].inner).toContain(`href="${s.link}"`);
    expect(bar[0].inner).not.toContain('h-10 w-10');

    expect(tokens(bar[0].attrs)).toContain('flex-wrap');
    const ten = Array.from({ length: 10 }, (_, i) => ({
      ...data.socials[0],
      link: `https://n${i}.com/x`,
    }));
    expect(tokens(lists(links('bar', ten as never))[0].attrs)).toContain('flex-wrap');

    expect(glyphs).toHaveLength(1);
    expect(tokens(glyphs[0].attrs)).not.toContain('p-1');
    expect(glyphs[0].attrs).not.toContain('color-mix');
    const buttons =
      glyphs[0].inner.match(/<a [^>]*class="[^"]*color-mix[^"]*h-10 w-10[^"]*"/g) ?? [];
    expect(buttons).toHaveLength(data.socials.length);
  });

  it.each([1, 2, 6])('wordmark draws one named tile per network (%i)', (count) => {
    const socials = [...data.socials, ...data.socials].slice(0, count).map((s, i) => ({
      ...s,
      link: `${s.link}/${i}`,
    }));
    const html = links('wordmark', socials);
    for (const s of socials) expect(html).toContain(`href="${s.link}"`);
    expect(html.match(/capitalize/g)).toHaveLength(count);
    expect(html).not.toContain('@frodo');
  });

  it('handles keep the @handle, wordmark leaves it out', () => {
    expect(links('handles').match(/>@frodo</g)).toHaveLength(5);
    expect(links('wordmark')).not.toContain('@frodo');
  });
});

describe('background tint', () => {
  type Rgb = [number, number, number];
  const parse = (c: string): [number, number, number, number] => {
    const hex = /^#([0-9a-f]{6})$/i.exec(c);
    if (hex)
      return [1, 3, 5].map((i) => parseInt(hex[1].slice(i - 1, i + 1), 16)).concat(1) as never;
    const fn = /^rgba?\(([^)]+)\)$/.exec(c);
    if (!fn) throw new Error(`unreadable colour ${c}`);
    const [r, g, b, a = '1'] = fn[1].split(',').map((s) => s.trim());
    return [+r, +g, +b, +a];
  };
  const over = (c: string, base: Rgb): Rgb => {
    const [r, g, b, a] = parse(c);
    return [r, g, b].map((v, i) => v * a + base[i] * (1 - a)) as Rgb;
  };
  const lum = (c: Rgb) => {
    const [r, g, b] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const patternOpacity = (palette?: Partial<CardDesign['palette']>) => {
    const base = applyOverrides(CARD_PRESETS.links, { background: 'dots' });
    const svg = renderToStaticMarkup(
      <CardBackground design={{ ...base, palette: { ...base.palette, ...palette } }} />
    );
    const found = /opacity:([0-9.]+)/.exec(svg);
    if (!found) throw new Error('pattern opacity not in the rendered markup');
    return Number(found[1]);
  };

  it('paints in the accent, not the ink', () => {
    const html = render('links', { background: 'blobs' });
    expect(html).toContain('text-[color:var(--card-accent)]');
    expect(html).not.toContain('text-[color:var(--card-ink)] opacity');
  });

  it('keeps the pattern subtle', () => {
    expect(patternOpacity()).toBeLessThanOrEqual(0.2);
    expect(patternOpacity()).toBeGreaterThan(0);
  });

  const schemePalettes = JSON.parse(schemePalettesRaw);
  const palettes = Object.entries(schemePalettes as Record<string, Record<string, Scheme>>).flatMap(
    ([layout, schemes]) =>
      Object.entries(schemes).flatMap(([id, s]) => [
        ...s.accents.map((accent) => ({ name: `${layout}/${id}/${accent}`, ...s, accent })),
      ])
  );
  const presets = Object.entries(CARD_PRESETS).map(([layout, d]) => ({
    name: `${layout}/preset`,
    ...d.palette,
  }));

  it.each([...presets, ...palettes])('$name: ink and muted stay AA over the pattern', (p) => {
    const op = patternOpacity(p);
    const ground = parse(p.ground).slice(0, 3) as Rgb;
    const accent = over(p.accent, ground);
    const blended = ground.map((g, i) => g * (1 - op) + accent[i] * op) as Rgb;
    expect(contrast(over(p.ink, blended), blended), 'ink').toBeGreaterThanOrEqual(4.5);
    if (contrast(over(p.muted, ground), ground) >= 4.5) {
      expect(contrast(over(p.muted, blended), blended), 'muted').toBeGreaterThanOrEqual(4.5);
    }
  });

  it('covers light and dark grounds', () => {
    const lums = palettes.map((p) => lum(parse(p.ground).slice(0, 3) as Rgb));
    expect(Math.min(...lums)).toBeLessThan(0.1);
    expect(Math.max(...lums)).toBeGreaterThan(0.5);
  });
});

describe('socials on the shared layouts and the collage page', () => {
  const draw = (layout: keyof typeof CARD_PRESETS, socials: string, wide: boolean) => {
    const design = applyOverrides(CARD_PRESETS[layout], { socials });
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
  const LAYOUTS = ['poster', 'board', 'collage', 'dossier'] as const;

  it.each(LAYOUTS)('%s: bar is a connected pill and glyphs are not, on card and page', (layout) => {
    for (const wide of [false, true]) {
      const socialLists = (html: string) =>
        [...html.matchAll(/<ul([^>]*data-socials[^>]*)>(.*?)<\/ul>/g)].map((m) => ({
          attrs: m[1],
          inner: m[2],
          tokens: (m[1].match(/class="([^"]*)"/)?.[1] ?? '').split(' '),
        }));
      const bar = socialLists(draw(layout, 'bar', wide));
      const glyphs = socialLists(draw(layout, 'glyphs', wide));
      expect(bar.length).toBeGreaterThan(0);
      expect(glyphs.length).toBe(bar.length);
      for (const b of bar) {
        expect(b.attrs).toContain('data-socials="bar"');
        expect(b.tokens).toEqual(expect.arrayContaining(['rounded-[1.25rem]', 'p-1']));
        // The layout's own padding, gap and border stay off the pill
        expect(b.tokens.filter((t) => /^!?(p[tblrxy]?|gap|border|flex-1)(-|$)/.test(t))).toEqual([
          'gap-1',
          'p-1',
        ]);
        expect(b.attrs).toContain('color-mix');
        expect(b.inner).toContain('h-9 w-9');
      }
      for (const g of glyphs) {
        expect(g.attrs).toContain('data-socials="glyphs"');
        expect(g.tokens).not.toContain('rounded-[1.25rem]');
        expect(g.tokens).not.toContain('p-1');
        expect(g.attrs).not.toContain('color-mix');
        expect(g.inner).not.toContain('h-9 w-9');
      }
    }
  });

  it.each(LAYOUTS)('%s: a bar of 10 networks wraps instead of overflowing', (layout) => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      type: `net${i}`,
      link: `https://net${i}.com/frodo`,
      children: 'frodo',
      icon: Icon,
    }));
    const design = applyOverrides(CARD_PRESETS[layout], { socials: 'bar' });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HomebaseCard design={design} data={{ ...data, socials: many } as unknown as CardData} />
      </MemoryRouter>
    );
    const list = /<ul([^>]*data-socials="bar"[^>]*)>/.exec(html);
    expect(list?.[1]).toContain('flex-wrap');
  });

  it.each(LAYOUTS)(
    '%s: wordmark on the compact card is a wrapping row with every network (3 and 6)',
    (layout) => {
      for (const count of [3, 6]) {
        const socials = Array.from({ length: count }, (_, i) => ({
          type: `net${i}`,
          link: `https://net${i}.com/frodo`,
          children: 'frodo',
          icon: Icon,
        }));
        const design = applyOverrides(CARD_PRESETS[layout], { socials: 'wordmark' });
        const html = renderToStaticMarkup(
          <MemoryRouter>
            <HomebaseCard design={design} data={{ ...data, socials } as unknown as CardData} />
          </MemoryRouter>
        );
        const list = /<ul([^>]*data-socials="wordmark"[^>]*)>(.*?)<\/ul>/.exec(html);
        expect(list).not.toBeNull();
        const tokens = (list?.[1].match(/class="([^"]*)"/)?.[1] ?? '').split(' ');
        expect(tokens).toContain('flex-wrap');
        expect(tokens).not.toContain('flex-col');
        for (const s of socials) expect(list?.[2]).toContain(`href="${s.link}"`);
        expect(list?.[2].match(/capitalize/g)).toHaveLength(count);
      }
    }
  );

  it('the collage page follows the chosen style instead of hard-coding two', () => {
    const outputs = (['glyphs', 'bar', 'wordmark', 'handles'] as const).map((s) =>
      draw('collage', s, true)
    );
    expect(new Set(outputs).size).toBe(4);
    expect(outputs[1]).toContain('data-socials="bar"');
    expect(outputs[2]).toContain('capitalize');
    expect(outputs[0]).not.toContain('capitalize');
  });
});

describe('background keeps the design colour', () => {
  const draw = (layout: keyof typeof CARD_PRESETS, overrides: object, wide: boolean) => {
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

  it.each(['poster', 'dossier', 'links'] as const)(
    '%s: none renders the same as no override, card and page',
    (layout) => {
      for (const wide of [false, true]) {
        const plain = draw(layout, {}, wide);
        expect(draw(layout, { background: 'none' }, wide)).toBe(plain);
        expect(draw(layout, { background: 'default' }, wide)).toBe(plain);
      }
    }
  );

  it.each([
    ['board', '<circle cx="-20" cy="150"', '<circle cx="120" cy="170"'],
    ['collage', 'card-speckle', 'card-speckle'],
  ] as const)('%s: none drops the preset art, default keeps it', (layout, cardArt, pageArt) => {
    for (const wide of [false, true]) {
      const art = wide ? pageArt : cardArt;
      expect(draw(layout, {}, wide)).toContain(art);
      expect(draw(layout, { background: 'default' }, wide)).toContain(art);
      expect(draw(layout, { background: 'none' }, wide)).not.toContain(art);
    }
  });

  it('a pattern layers over the links wash and the ground art', () => {
    const wash = 'radial-gradient(closest-side,color-mix(in_srgb,var(--card-accent)_17%';
    expect(draw('links', { background: 'dots' }, false)).toContain(wash);
    expect(draw('links', { background: 'dots' }, true)).toContain(wash);
    expect(draw('board', { background: 'dots' }, false)).toContain('<circle cx="-20" cy="150"');
  });
});

describe('label buttons', () => {
  const LABEL = {
    blocks: [
      { kind: 'links', presentation: 'label' },
      { kind: 'moments', presentation: 'label' },
    ],
  };

  it.each(['poster', 'board', 'collage', 'dossier', 'links'] as const)(
    '%s draws each link as its label alone, with no address line',
    (layout) => {
      const html = render(layout, LABEL);
      expect(html).toContain('Shire Weekly');
      expect(html).toContain('Feed');
      expect(html).not.toMatch(/>[^<]*shire\.example/);
      expect(html).toContain('justify-center');
    }
  );

  it('links design gives the first link no featured tile', () => {
    const html = render('links', LABEL);
    expect(html).not.toContain('text-[20px]');
    expect(html).not.toContain('<img');
  });
});

describe('hairline rows', () => {
  it.each(['poster', 'collage', 'dossier'] as const)(
    '%s keeps its rows when a block it does not draw is a button',
    (layout) => {
      const rows = [
        { kind: 'links', presentation: 'row' },
        { kind: 'moments', presentation: 'row' },
      ];
      expect(render(layout, { blocks: [...rows, { kind: 'posts', presentation: 'boxed' }] })).toBe(
        render(layout, { blocks: rows })
      );
    }
  );
});

describe('link style and featured link', () => {
  const links = [
    { id: 'a', text: 'Shire Weekly', target: 'https://shire.example/weekly' },
    { id: 'b', text: 'Code', target: 'https://github.com/homebase-id' },
    { id: 'c', text: 'Red Book', target: 'https://bree.example/red-book', featured: true },
  ];
  const draw = (
    layout: keyof typeof CARD_PRESETS,
    entries: CardData['links'],
    page = false,
    overrides?: unknown
  ) => {
    const design = applyOverrides(CARD_PRESETS[layout], overrides);
    const node = { ...data, links: entries };
    return renderToStaticMarkup(
      <MemoryRouter>
        {page ? (
          <CardPage design={design} data={node} />
        ) : (
          <HomebaseCard design={design} data={node} />
        )}
      </MemoryRouter>
    );
  };
  const tileOf = (html: string, href: string) => {
    const start = html.indexOf(`<a href="${href}"`);
    return html.slice(start, html.indexOf('</a>', start));
  };
  const thumb = { src: 'data:image/png;base64,iVBORw0KGgo=' };

  it('links design draws the featured link as the featured tile, the rest in their order', () => {
    const html = draw('links', links);
    expect(tileOf(html, 'https://bree.example/red-book')).toContain('text-[20px]');
    expect(tileOf(html, 'https://shire.example/weekly')).not.toContain('text-[20px]');
    expect(html.indexOf('Red Book')).toBeLessThan(html.indexOf('Shire Weekly'));
    expect(html.indexOf('Shire Weekly')).toBeLessThan(html.indexOf('>Code<'));
  });

  it('links design keeps the first link featured when none is chosen', () => {
    const html = draw(
      'links',
      links.map((link) => ({ ...link, featured: false }))
    );
    expect(tileOf(html, 'https://shire.example/weekly')).toContain('text-[20px]');
  });

  it.each(['poster', 'board', 'collage', 'dossier'] as const)(
    '%s page puts the featured link in its top bar',
    (layout) => {
      const html = draw(layout, links, true);
      const nav = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
      expect(nav).toContain('Red Book');
      expect(nav).not.toContain('Shire Weekly');
    }
  );

  it('a featured link that cannot be drawn leaves the first one featured', () => {
    const html = draw('board', [links[0], { ...links[2], text: '' }], true);
    const nav = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    expect(nav).toContain('Shire Weekly');
  });

  it('links design draws a known site as its brand glyph instead of a favicon', () => {
    const tile = tileOf(draw('links', links), 'https://github.com/homebase-id');
    expect(tile).toContain('<svg');
    expect(tile).not.toContain('favicon.ico');
  });

  it('links design draws the chosen icon, no mark for none, and a square thumbnail', () => {
    const html = draw('links', [
      links[0],
      { id: 'i', text: 'Icon', target: 'https://icon.example', style: 'icon', icon: 'book' },
      { id: 'n', text: 'None', target: 'https://none.example', style: 'none' },
      { id: 't', text: 'Thumb', target: 'https://thumb.example', style: 'thumb', thumb },
    ]);
    const icon = tileOf(html, 'https://icon.example');
    expect(icon).not.toContain('favicon.ico');
    expect(icon).toContain('<svg');
    const none = tileOf(html, 'https://none.example');
    expect(none).not.toContain('favicon.ico');
    expect(none).not.toContain('>N<');
    const square = tileOf(html, 'https://thumb.example');
    expect(square).toContain(`src="${thumb.src}"`);
    expect(square).toContain('h-10 w-10');
    expect(square).not.toContain('favicon.ico');
  });

  it('links design runs the featured thumbnail across the tile', () => {
    const html = draw('links', [{ ...links[0], style: 'thumb', thumb }]);
    const tile = tileOf(html, 'https://shire.example/weekly');
    expect(tile).toContain('aspect-[2/1]');
    expect(tile).toContain(`src="${thumb.src}"`);
  });

  it('shared rows draw the brand glyph or chosen icon in place of the globe, and nothing for none', () => {
    const rows = { blocks: [{ kind: 'links', presentation: 'row' }] };
    const html = draw(
      'dossier',
      [links[1], { id: 'n', text: 'None', target: 'https://none.example', style: 'none' }],
      false,
      rows
    );
    expect(tileOf(html, 'https://github.com/homebase-id')).toContain('<svg');
    expect(tileOf(html, 'https://none.example')).not.toContain('<svg');
  });

  it('app mode keeps a data: thumbnail and the featured flag, and drops a thumbnail by address', () => {
    const dropped = vi.fn();
    const node = toCardData(
      {
        odinId: 'frodo.dotyou.cloud',
        links: [
          { id: '1', text: 'A', target: 'https://a.example', style: 'thumb', thumb },
          {
            id: '2',
            text: 'B',
            target: 'https://b.example',
            style: 'thumb',
            thumb: { src: 'https://b.example/og.png' },
            featured: true,
          },
        ],
      },
      dropped
    );
    expect(node.links).toEqual([
      { id: '1', text: 'A', target: 'https://a.example', style: 'thumb', thumb },
      {
        id: '2',
        text: 'B',
        target: 'https://b.example',
        style: 'thumb',
        thumb: undefined,
        featured: true,
      },
    ]);
    expect(dropped).toHaveBeenCalledWith('links[1].thumb.src is not a data: URL, dropped');
  });
});
