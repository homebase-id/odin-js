import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardPage } from './CardPage';
import { resolveEmbedDesign, resolveRequestDesign } from './resolveDesign';
import { toCardData } from './toCardData';
import {
  BLOCK_KINDS,
  BUTTON_CORNERS,
  BUTTON_FILLS,
  BUTTON_SHADOWS,
  FONT_STACKS,
  PRESENTATIONS,
  SHAPES,
  SOCIALS,
} from './CardDesign';
import specsRaw from './__fixtures__/design-specs.json?raw';

/*
 * __fixtures__/matrix-<design>-<public|circle>-<overrides|plain>.json and design-specs.json are written by chat-kmp
 * (CardDesignMatrixGoldenTest) from its real buildCardPayload and CardDesignSpecs.
 */

const specs = JSON.parse(specsRaw);
// chat-kmp still sends the retired 'chat' block kind; applyOverrides drops it
const RETIRED_KINDS = ['chat'];
const current = (kinds: string[]) => kinds.filter((kind) => !RETIRED_KINDS.includes(kind));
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

const raws = import.meta.glob('./__fixtures__/matrix-*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

type Payload = {
  design: string;
  data: {
    odinId: string;
    photo?: { src: string };
    links: { id: string; text: string; target: string }[];
    socials: { type: string; username: string }[];
  };
  audience: { kind: 'public' | 'circle'; label?: string };
  overrides?: {
    palette: Record<string, string>;
    type: Record<string, string>;
    portraits: Record<string, unknown>[];
    blocks: { kind: string; presentation: string }[];
    socials: string;
    buttons: Record<string, string>;
  };
};

const fixtures = Object.entries(raws).map(([path, raw]) => {
  const [, design, audience, variant] =
    /matrix-(\w+)-(public|circle)-(overrides|plain)\.json$/.exec(path)!;
  return {
    name: `${design}/${audience}/${variant}`,
    design,
    audience,
    variant,
    payload: JSON.parse(raw) as Payload,
  };
});

const DESIGNS = ['poster', 'board', 'collage', 'dossier', 'links', 'bento', 'cover', 'pass', 'tabs', 'spine', 'mono'];

describe('chat-kmp matrix fixtures', () => {
  it('cover every design x audience x overrides combination', () => {
    expect(fixtures).toHaveLength(DESIGNS.length * 4);
  });

  it.each(fixtures)(
    '$name: resolves to its design and drops no override field',
    ({ design, payload, variant }) => {
      const resolved = resolveRequestDesign(payload);
      expect(resolved.layout).toBe(design);
      if (variant === 'plain') {
        expect(payload.overrides).toBeUndefined();
        expect(resolved).toEqual(CARD_PRESETS[design as keyof typeof CARD_PRESETS]);
        return;
      }
      const o = payload.overrides!;
      expect(Object.keys(payload).sort()).toEqual(['audience', 'data', 'design', 'overrides']);
      expect(resolved.palette).toEqual(o.palette);
      expect(resolved.type).toEqual({ ...resolved.type, ...o.type });
      expect(resolved.type.display).toBe(o.type.display);
      expect(resolved.type.text).toBe(o.type.text);
      expect(resolved.type.label).toBe(o.type.label);
      expect(resolved.type.displayCase).toBe(o.type.displayCase);
      expect(resolved.portraits).toEqual([o.portraits[0]]);
      const blocks = o.blocks.filter((b) => !RETIRED_KINDS.includes(b.kind));
      expect(resolved.blocks.map((b) => b.kind)).toEqual(blocks.map((b) => b.kind));
      for (const block of blocks) expect(resolved.blocks).toContainEqual(block);
      expect(resolved.socials).toBe(o.socials);
      expect(resolved.buttons).toEqual(o.buttons);
    }
  );

  it.each(fixtures)(
    '$name: renders card and page with the payload data and no console errors',
    ({ payload }) => {
      const onDropped = vi.fn();
      const design = resolveRequestDesign(payload);
      const node = toCardData(payload.data, onDropped, payload.audience);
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
        expect(out).toContain(payload.data.photo!.src);
        for (const social of payload.data.socials) expect(out).toContain(social.username);
        const linksBlock = design.blocks.some((b) => b.kind === 'links');
        for (const link of payload.data.links) {
          if (linksBlock) {
            expect(out).toContain(link.text);
            expect(out).toContain(new URL(link.target).host);
          }
        }
      }
      expect(onDropped).not.toHaveBeenCalled();
      expect(errors.mock.calls.filter(([m]) => !String(m).includes('useLayoutEffect'))).toEqual([]);
      expect(warns).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    }
  );

  it('collage page renders every link in the payload', () => {
    const { payload } = fixtures.find((f) => f.name === 'collage/circle/plain')!;
    const out = renderToStaticMarkup(
      <MemoryRouter>
        <CardPage
          design={resolveRequestDesign(payload)}
          data={toCardData(payload.data, () => undefined, payload.audience)}
        />
      </MemoryRouter>
    );
    for (const link of payload.data.links) expect(out).toContain(link.text);
  });

  it('circle payloads carry the circle-only link and photo, public ones only the public ones', () => {
    for (const f of fixtures) {
      const texts = f.payload.data.links.map((l) => l.text);
      if (f.audience === 'circle') {
        expect(texts).toContain('Friends only');
        expect(f.payload.data.photo?.src).toBe('data:image/jpeg;base64,friends-key');
        expect(f.payload.audience).toEqual({ kind: 'circle' });
      } else {
        expect(texts).toEqual(['Public site']);
        expect(f.payload.data.photo?.src).toBe('data:image/jpeg;base64,public-key');
        expect(f.payload.audience).toEqual({ kind: 'public' });
      }
    }
  });
});

describe('unknown design ids', () => {
  it('fall back to the default design on a render request', () => {
    for (const id of ['nope', '', 'toString', '__proto__', 'LINKS', undefined]) {
      expect(resolveRequestDesign({ design: id, overrides: { socials: 'bar' } })).toEqual(
        CARD_PRESETS.board
      );
    }
  });

  it('fall back to the default design on an embed, without applying the unknown card overrides', () => {
    const design = resolveEmbedDesign({
      card: { design: 'future-design', overrides: { socials: 'bar' } },
    });
    expect(design).toEqual(CARD_PRESETS.board);
  });
});

describe('chat-kmp CardDesignSpecs against what odin-js supports', () => {
  const ids = specs.ids as string[];
  const kotlinSpecs = specs.specs as Record<
    string,
    'none' | { options: string[]; portraitSlots: number; schemes: string[] }
  >;

  it('declares exactly the design ids odin-js has a layout for', () => {
    expect([...ids].sort()).toEqual(Object.keys(CARD_PRESETS).sort());
  });

  it('declares a spec for every design id', () => {
    for (const id of ids) expect(kotlinSpecs[id], `CardDesignSpecs.of("${id}")`).not.toBe('none');
  });

  it('shares the option vocabularies', () => {
    expect(specs.fonts).toEqual(Object.keys(FONT_STACKS));
    expect(specs.portraitShapes).toEqual([...SHAPES]);
    expect(specs.socialsStyles).toEqual([...SOCIALS]);
    expect(current(specs.blockKinds)).toEqual([...BLOCK_KINDS]);
    expect(specs.presentations).toEqual([...PRESENTATIONS]);
    expect(specs.buttonFills).toEqual([...BUTTON_FILLS]);
    expect(specs.buttonCorners).toEqual([...BUTTON_CORNERS]);
    expect(specs.buttonShadows).toEqual([...BUTTON_SHADOWS]);
  });

  it.each(DESIGNS)(
    '%s: each declared option and the portrait slot count is something the layout supports',
    (id) => {
      const spec = kotlinSpecs[id];
      if (spec === 'none') return;
      const preset = CARD_PRESETS[id as keyof typeof CARD_PRESETS];
      expect(spec.portraitSlots).toBe(preset.portraits.length);
      if (spec.options.includes('PORTRAIT_SHAPE'))
        expect(preset.portraits.length).toBeGreaterThan(0);
      if (spec.options.includes('BLOCK_ORDER'))
        expect(preset.blocks.map((b) => b.kind).sort()).toEqual([...BLOCK_KINDS]);
    }
  );
});

describe('portrait size on every layout that declares it', () => {
  const photo = { src: 'https://img.example/frodo.jpg' };
  const data = {
    ...toCardData(
      { odinId: 'frodo.dotyou.cloud', firstName: 'Frodo', links: [], socials: [] },
      () => undefined
    ),
    photo,
    header: photo,
  };
  const draw = (layout: keyof typeof CARD_PRESETS, size: string, wide: boolean) => {
    const design = applyOverrides(CARD_PRESETS[layout], {
      portraits: [{ source: 'photo', shape: 'circle', size }],
    });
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
  const declaring = Object.keys(specs.specs).filter((id) =>
    specs.specs[id].options.includes('PORTRAIT_SIZE')
  );

  it('every layout that draws a portrait declares it', () => {
    const drawing = Object.keys(specs.specs).filter((id) => specs.specs[id].portraitSlots > 0);
    expect([...declaring].sort()).toEqual(drawing.sort());
  });

  it.each(declaring)('%s: small and large change the output on card and page', (layout) => {
    for (const wide of [false, true]) {
      const medium = draw(layout as keyof typeof CARD_PRESETS, 'medium', wide);
      for (const size of specs.portraitSizes.filter((s: string) => s !== 'medium'))
        expect(draw(layout as keyof typeof CARD_PRESETS, size, wide), `${layout} ${size}`).not.toBe(
          medium
        );
    }
  });
});

describe('links layout honours each option chat-kmp exposes for it', () => {
  const data = toCardData(
    {
      odinId: 'frodo.dotyou.cloud',
      firstName: 'Frodo',
      photo: { src: 'data:image/png;base64,AAAA' },
      links: [{ id: '1', text: 'Shire Weekly', target: 'https://shire.example/w' }],
      socials: [{ type: 'twitter', username: 'frodo' }],
    },
    () => undefined
  );
  const html = (overrides: unknown) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <HomebaseCard design={applyOverrides(CARD_PRESETS.links, overrides)} data={data} />
      </MemoryRouter>
    );

  it('colours, accent, fonts, shape, socials style', () => {
    const palette = { ground: '#112233', accent: '#ABCDEF', ink: '#F0F0F0' };
    const out = html({ palette, type: { display: 'caveat', text: 'newsreader' } });
    expect(out.toLowerCase()).toContain('#112233');
    expect(out.toLowerCase()).toContain('#abcdef');
    expect(out).toContain('Caveat');
    expect(out).toContain('Newsreader');
    expect(html({ portraits: [{ shape: 'square' }] })).toContain('--links-tile-radius:6px');
    expect(html({ portraits: [{ shape: 'ellipse' }] })).toContain('--links-tile-radius:18px');
    expect(html({ socials: 'handles' })).toContain('@frodo');
  });

  it('portrait size: every size chat-kmp declares is applied', () => {
    expect(specs.specs.links.options).toContain('PORTRAIT_SIZE');
    expect(html({ portraits: [{ size: 'medium' }] })).not.toContain('zoom');
    for (const size of specs.portraitSizes.filter((s: string) => s !== 'medium'))
      expect(html({ portraits: [{ size }] }), size).toContain('zoom');
    expect(html({ portraits: [{ size: 'small' }] })).not.toEqual(
      html({ portraits: [{ size: 'large' }] })
    );
  });

  it('background: a declared background changes the links card', () => {
    expect(html({ background: 'dots' })).not.toEqual(html({ background: 'none' }));
  });

  it('block order', () => {
    const out = html({ blocks: [{ kind: 'links' }] });
    expect(out).toContain('Shire Weekly');
  });
});

describe('link presentation on every design', () => {
  const data = toCardData(
    {
      odinId: 'frodo.dotyou.cloud',
      firstName: 'Frodo',
      photo: { src: 'data:image/png;base64,AAAA' },
      links: [
        { id: '1', text: 'Shire Weekly', target: 'https://shire.example/w' },
        { id: '2', text: 'Second Breakfast', target: 'https://shire.example/b' },
      ],
      socials: [],
    },
    () => undefined
  );
  const draw = (layout: keyof typeof CARD_PRESETS, presentation: string, wide: boolean) => {
    const design = applyOverrides(CARD_PRESETS[layout], {
      blocks: [{ kind: 'links', presentation }],
    });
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

  it('simple: an unlabelled link shows under every presentation', () => {
    const bare = {
      ...data,
      links: [{ id: '3', text: '', target: 'https://shire.example/w' }],
    };
    for (const presentation of PRESENTATIONS) {
      const design = applyOverrides(CARD_PRESETS.links, {
        blocks: [{ kind: 'links', presentation }],
      });
      const out = renderToStaticMarkup(
        <MemoryRouter>
          <HomebaseCard design={design} data={bare} />
        </MemoryRouter>
      );
      expect(out, presentation).toContain('>Shire<');
    }
  });

  const styled = DESIGNS.filter((id) => specs.specs[id].options.includes('BLOCK_STYLE'));
  it.each(styled)('%s: each presentation draws the links differently', (layout) => {
    for (const wide of layout === 'dossier' ? [false] : [false, true]) {
      const outputs = PRESENTATIONS.map((p) => draw(layout as keyof typeof CARD_PRESETS, p, wide));
      for (const out of outputs) expect(out).toContain('Shire Weekly');
      expect(new Set(outputs).size, `${layout} wide=${wide}`).toBe(PRESENTATIONS.length);
    }
  });
});
