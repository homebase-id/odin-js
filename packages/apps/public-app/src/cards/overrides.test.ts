import { describe, expect, it } from 'vitest';
import { cardVars, PRESENTATIONS } from './CardDesign';
import { applyFields, applyOverrides, readImageRef, readLinks, readOwnPhoto } from './overrides';
import type { CardData } from './useCardData';
import { CARD_PRESETS } from './presets';
import { pickCard } from './pickCard';
import { resolveEmbedDesign, resolveRequestDesign } from './resolveDesign';
import { PUBLIC_TEMPLATE } from './audienceTemplates';

const board = CARD_PRESETS.board;
const publicTemplate = applyOverrides(
  CARD_PRESETS[PUBLIC_TEMPLATE.design],
  PUBLIC_TEMPLATE.overrides
);
const collage = CARD_PRESETS.collage;

describe('applyOverrides', () => {
  it('returns the preset unchanged for empty or non-object overrides', () => {
    for (const preset of Object.values(CARD_PRESETS)) {
      expect(applyOverrides(preset, {})).toEqual(preset);
      expect(applyOverrides(preset, undefined)).toEqual(preset);
      expect(applyOverrides(preset, 'x')).toEqual(preset);
      expect(applyOverrides(preset, [])).toEqual(preset);
    }
  });

  it('reads the background pattern; default and unknown values keep the preset', () => {
    for (const background of ['none', 'circles', 'blobs', 'dots', 'waves', 'lines']) {
      expect(applyOverrides(board, { background }).background).toBe(background);
    }
    for (const background of ['default', 'bogus', 3]) {
      expect(applyOverrides(board, { background })).toEqual(board);
    }
  });

  it('applies valid overrides', () => {
    const design = applyOverrides(board, {
      palette: { ground: '#112233', accent: '#ABCDEF' },
      type: { display: 'caveat', displayCase: 'upper' },
      portraits: [{ shape: 'square', ring: 2, tilt: 5, mono: true }],
      socials: 'handles',
      blocks: [{ kind: 'posts', presentation: 'row' }, { kind: 'links' }],
      bogus: 1,
    });
    expect(design.palette).toEqual({ ...board.palette, ground: '#112233', accent: '#ABCDEF' });
    expect(design.type).toEqual({ ...board.type, display: 'caveat', displayCase: 'upper' });
    expect(design.portraits).toEqual([
      { source: 'photo', shape: 'square', ring: 2, shadow: 'hard', tilt: 5, mono: true },
    ]);
    expect(design.socials).toBe('handles');
    expect(design.blocks).toEqual([
      { kind: 'posts', presentation: 'row' },
      { kind: 'links', presentation: 'boxed' },
    ]);
    expect(design).not.toHaveProperty('bogus');
    expect(board.palette.ground).toBe('#1F4E8C');
  });

  it('drops each invalid kind and keeps the preset value', () => {
    const design = applyOverrides(board, {
      palette: {
        ground: 'red',
        ink: '#fff',
        muted: 'rgba(0,0,0,0.5)',
        accent: 42,
        surface: '#12345g',
      },
      type: { display: 'comic-sans', text: 3, displayCase: 'shout' },
      portraits: [{ shape: 'star', source: 'x' }, 'nope', { shape: 'square', ring: 99, tilt: 'a' }],
      blocks: [
        { kind: 'video' },
        { kind: 'chat' }, // retired with the chat web app; stored designs may still name it
        { kind: 'links', presentation: 'neon' },
        { kind: 'links' },
        7,
      ],
      socials: 'rainbow',
    });
    expect(design.palette).toEqual(board.palette);
    expect(design.type).toEqual(board.type);
    expect(design.portraits).toEqual([{ ...board.portraits[0], shape: 'circle' }]);
    expect(design.blocks).toEqual([{ kind: 'links', presentation: 'boxed' }]);
    expect(design.socials).toBe(board.socials);
  });

  it('drops invalid portrait fields at any index and keeps the preset portrait', () => {
    const bad = { ring: 99, tilt: 'a', shadow: 'x', tape: 1, mono: 'y' };
    const preset = { source: 'photo', shape: 'circle', ring: 4, shadow: 'hard' };
    expect(board.portraits[0]).toEqual(preset);
    for (const portraits of [
      [bad],
      [{ ring: -1 }],
      [{ tilt: 16 }],
      [{ tilt: -16, ring: 13 }],
      [{ ring: Infinity, tilt: NaN }],
      [bad, bad],
    ]) {
      expect(applyOverrides(board, { portraits }).portraits[0]).toEqual(preset);
    }
    expect(
      applyOverrides(board, { portraits: [{ ring: 12, tilt: -15, tape: true }] }).portraits[0]
    ).toEqual({ ...preset, ring: 12, tilt: -15, tape: true });
  });

  it('keeps the preset blocks and portraits when nothing valid remains', () => {
    const design = applyOverrides(board, { blocks: [{ kind: 'x' }], portraits: [1, 2] });
    expect(design.blocks).toEqual(board.blocks);
    expect(design.portraits).toEqual(board.portraits);
  });

  it('cannot invent a portrait past the cap or prototype-poison fonts', () => {
    const design = applyOverrides(collage, {
      portraits: [{}, {}, { shape: 'circle', source: 'photo' }],
      type: { display: 'toString' },
    });
    expect(design.portraits).toHaveLength(2);
    expect(design.type.display).toBe(collage.type.display);
  });

  it('changes what is rendered (css variables) only when overridden', () => {
    expect(cardVars(applyOverrides(board, {}))).toEqual(cardVars(board));
    const changed = cardVars(applyOverrides(board, { palette: { ground: '#000000' } })) as Record<
      string,
      string
    >;
    expect(changed['--card-ground']).toBe('#000000');
    expect(changed.backgroundColor).toBe('#000000');
  });

  it('flows from the attribute through pickCard into the design', () => {
    const file = {
      fileMetadata: {
        appData: {
          content: {
            priority: 1000,
            data: { design: 'board', overrides: { socials: 'bar', palette: { ink: '#000000' } } },
          },
        },
      },
    };
    const picked = pickCard([file]);
    expect(applyOverrides(board, picked?.overrides).palette.ink).toBe('#000000');
  });
});

describe('design resolution', () => {
  const overrides = { palette: { ground: '#000000' } };
  const ground = (d: Parameters<typeof cardVars>[0]) =>
    (cardVars(d) as Record<string, string>)['--card-ground'];

  it('app mode: overrides in the request reach the design that is rendered', () => {
    expect(resolveRequestDesign({ design: 'board' })).toEqual(board);
    const r = resolveRequestDesign({ design: 'board', overrides });
    expect(r.layout).toBe('board');
    expect(ground(r)).toBe('#000000');
  });

  it('an unknown design falls back to the default design, in both modes', () => {
    expect(resolveRequestDesign({ design: 'nope', overrides })).toEqual(board);
    expect(resolveRequestDesign({ design: undefined })).toEqual(board);
    expect(resolveEmbedDesign({ param: 'nope' })).toEqual(board);
    expect(
      resolveEmbedDesign({ card: { design: 'nope', overrides }, themeDesign: 'nope' })
    ).toEqual(board);
  });

  it('web mode: card overrides apply when the card attribute chose the layout', () => {
    const r = resolveEmbedDesign({ card: { design: 'collage', overrides }, themeDesign: 'board' });
    expect(r.layout).toBe('collage');
    expect(ground(r)).toBe('#000000');
  });

  it('web mode: ?design= is the bare preset', () => {
    const r = resolveEmbedDesign({ param: 'poster', card: { design: 'poster', overrides } });
    expect(r).toEqual(CARD_PRESETS.poster);
  });

  it('web mode: no card attribute leaves the legacy preset untouched', () => {
    expect(resolveEmbedDesign({ card: null, themeDesign: 'dossier' })).toEqual(
      CARD_PRESETS.dossier
    );
    expect(resolveEmbedDesign({})).toEqual(publicTemplate);
  });

  it('web mode: overrides are not painted on a layout the card did not choose', () => {
    for (const design of [undefined, 'bogus']) {
      const r = resolveEmbedDesign({ card: { design, overrides }, themeDesign: 'dossier' });
      expect(r.layout).toBe('dossier');
      expect(r).toEqual(CARD_PRESETS.dossier);
    }
    expect(resolveEmbedDesign({ card: { overrides } })).toEqual(board);
  });

  it('reads the portrait size and drops anything else', () => {
    for (const size of ['small', 'medium', 'large']) {
      expect(applyOverrides(board, { portraits: [{ size }] }).portraits[0].size).toBe(size);
    }
    for (const size of ['huge', 3, null, 'Small']) {
      expect(applyOverrides(board, { portraits: [{ size }] }).portraits[0]).toEqual(
        board.portraits[0]
      );
    }
  });
});

describe('block presentation', () => {
  it('every design takes each presentation as an override and keeps its own when unset', () => {
    for (const preset of Object.values(CARD_PRESETS)) {
      for (const presentation of PRESENTATIONS) {
        const design = applyOverrides(preset, { blocks: [{ kind: 'links', presentation }] });
        expect(design.blocks.find((b) => b.kind === 'links')?.presentation).toBe(presentation);
      }
      const links = (blocks: typeof preset.blocks) => blocks.find((b) => b.kind === 'links');
      expect(links(applyOverrides(preset, { blocks: [{ kind: 'links' }] }).blocks)).toEqual(
        links(preset.blocks)
      );
    }
  });
});

describe('buttons', () => {
  it('reads each part on its own and drops unknown values', () => {
    expect(
      applyOverrides(board, { buttons: { fill: 'glass', corners: 'pill', shadow: 'hard' } }).buttons
    ).toEqual({ fill: 'glass', corners: 'pill', shadow: 'hard' });
    expect(applyOverrides(board, { buttons: { corners: 'square', fill: 'neon' } }).buttons).toEqual(
      { corners: 'square' }
    );
    for (const buttons of [{}, { fill: 3 }, 'pill', null, []]) {
      expect(applyOverrides(board, { buttons })).toEqual(board);
    }
  });

  it('sets only the chosen parts as css variables, so the rest keep each block its own look', () => {
    const vars = (buttons: unknown) =>
      cardVars(applyOverrides(board, { buttons })) as Record<string, string>;
    expect(Object.keys(vars(undefined)).filter((k) => k.startsWith('--card-button'))).toEqual([]);
    const corners = vars({ corners: 'pill' });
    expect(corners['--card-button-radius']).toBe('9999px');
    expect(corners['--card-button-bg']).toBeUndefined();
    expect(corners['--card-button-shadow']).toBeUndefined();
    expect(vars({ fill: 'outline' })['--card-button-bg']).toBe('transparent');
    expect(vars({ shadow: 'hard' })['--card-button-shadow']).toContain('4px 4px 0 0');
  });

  it('frosts glass on a light ground and fills it mostly with a dark ground, so nothing behind shows through the label', () => {
    const bg = (ground: string) =>
      (
        cardVars(
          applyOverrides(board, { palette: { ground }, buttons: { fill: 'glass' } })
        ) as Record<string, string>
      )['--card-button-bg'];
    expect(bg('#F1F3F6')).toBe('rgba(255,255,255,0.55)');
    expect(bg('#14120F')).toBe('color-mix(in srgb, var(--card-ground) 60%, rgba(255,255,255,0.3))');
  });

  it('keeps outline see-through, and gives it a translucent plate only under a bold pattern', () => {
    const bg = (overrides: object) =>
      (
        cardVars(applyOverrides(board, { buttons: { fill: 'outline' }, ...overrides })) as Record<
          string,
          string
        >
      )['--card-button-bg'];
    const plate = 'color-mix(in srgb, var(--card-ground) 78%, transparent)';
    expect(bg({})).toBe('transparent');
    expect(bg({ background: 'circles', backdrop: { strength: 'subtle' } })).toBe('transparent');
    expect(bg({ background: 'circles', backdrop: { strength: 'bold' } })).toBe(plate);
    expect(bg({ background: 'circles', backdrop: { strength: 0.7 } })).toBe(plate);
    expect(bg({ background: 'photo', backdrop: { source: 'photo' } })).toBe('transparent');
    expect(bg({ background: 'gradient' })).toBe('transparent');
    // grey ink is 6.1:1 on black, but 4.2:1 once a medium white pattern lifts the ground
    const grey = { palette: { ground: '#000000', ink: '#8A8A8A', accent: '#FFFFFF' } };
    expect(bg({ ...grey, background: 'dots', backdrop: { strength: 'medium' } })).toBe(plate);
    expect(bg({ ...grey, background: 'dots', backdrop: { strength: 0.55 } })).toBe(plate);
    expect(bg({ ...grey, background: 'dots', backdrop: { strength: 0.5 } })).toBe('transparent');
    expect(bg({ ...grey, background: 'dots', backdrop: { strength: 'subtle' } })).toBe(
      'transparent'
    ); // muted in the button's subtitle counts too, when it reads on the bare ground
    const greyMuted = {
      palette: { ground: '#000000', ink: '#FFFFFF', muted: '#8A8A8A', accent: '#FFFFFF' },
    };
    expect(bg({ ...greyMuted, background: 'dots', backdrop: { strength: 'medium' } })).toBe(plate);
    const hover = (
      cardVars(
        applyOverrides(board, {
          buttons: { fill: 'outline' },
          background: 'circles',
          backdrop: { strength: 'bold' },
        })
      ) as Record<string, string>
    )['--card-button-hover'];
    expect(hover).toContain('78%');
  });
});

describe('own photo', () => {
  const fileId = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';

  it('reads ownPhoto with a string fileId and key', () => {
    expect(readOwnPhoto({ ownPhoto: { fileId, key: 'crd_pht0' } })).toEqual({
      fileId,
      key: 'crd_pht0',
    });
  });

  it('drops ownPhoto missing a part or with a part that is not a string', () => {
    for (const ownPhoto of [
      { fileId },
      { key: 'crd_pht0' },
      { fileId: 7, key: 'crd_pht0' },
      { fileId, key: null },
      'crd_pht0',
      [fileId, 'crd_pht0'],
    ])
      expect(readOwnPhoto({ ownPhoto })).toBeUndefined();
    expect(readOwnPhoto(undefined)).toBeUndefined();
  });

  it('is a source for the photo backdrop and the header, not for a portrait', () => {
    expect(
      applyOverrides(board, { background: 'photo', backdrop: { source: 'own' } }).backdrop
    ).toEqual({ kind: 'photo', source: 'own', dim: 'medium' });
    expect(
      applyOverrides(CARD_PRESETS.links, { header: { layout: 'hero', source: 'own' } }).header
    ).toEqual({ layout: 'hero', source: 'own' });
    expect(
      applyOverrides(board, { portraits: [{ source: 'own', shape: 'square' }] }).portraits[0].source
    ).toBe(board.portraits[0].source);
  });
});

describe('card items', () => {
  const link = { id: 'l1', text: 'Shire Weekly', target: 'https://shire.example/weekly' };
  const site = {
    odinId: 'frodo.dotyou.cloud',
    links: [link],
    socials: [],
    posts: [],
  } as unknown as CardData;
  const withItems = (items: unknown, fields: Record<string, unknown> = {}) =>
    applyFields(site, { fields: { ...fields, items } }, {}).links;
  const smiles = (n: number) => '😀'.repeat(n);

  it('places items by fields.order among the links, unlisted ones after them', () => {
    const items = [
      { id: 'a', kind: 'text', text: 'After' },
      { id: 'b', kind: 'header', text: 'Before' },
      { id: 'c', kind: 'text', text: 'Unlisted' },
    ];
    expect(withItems(items, { order: ['b', 'l1', 'a'] }).map((e) => e.id)).toEqual([
      'b',
      'l1',
      'a',
      'c',
    ]);
  });

  it('drops hidden items', () => {
    const shown = { id: 'cc', kind: 'text', text: 'Shown' };
    const items = [{ id: 'aaaa-bb', kind: 'text', text: 'Secret' }, shown];
    expect(withItems(items, { hidden: ['AAAABB'] })).toEqual([link, shown]);
  });

  it('cuts headers at 60 and text at 280 code points, not UTF-16 units', () => {
    const [header, text] = withItems([
      { id: 'h', kind: 'header', text: smiles(61) },
      { id: 't', kind: 'text', text: smiles(281) },
    ]).slice(1);
    expect(header.text).toBe(smiles(60));
    expect(text.text).toBe(smiles(280));
  });

  it('keeps at most 20 items', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      id: `${i}`,
      kind: 'text',
      text: `${i}`,
    }));
    expect(withItems(items)).toHaveLength(21);
  });

  it('drops unknown kinds, blank or non-string text and non-records', () => {
    const items = [
      { id: 'x', kind: 'link', text: 'Nope' },
      { id: 'y', kind: 'text', text: '   ' },
      { id: 'z', kind: 'header', text: 3 },
      { kind: 'header', text: 'No id' },
      'header',
      { id: 'ok', kind: 'header', text: ' Kept ' },
    ];
    expect(withItems(items)).toEqual([link, { id: 'ok', kind: 'header', text: 'Kept' }]);
  });

  it('leaves a payload without items as it was', () => {
    expect(applyFields(site, { fields: { order: ['l1'] } }, {})).toEqual(site);
    expect(withItems('nope')).toEqual([link]);
  });

  it('app mode applies the same limits to items placed in data.links and keeps their place', () => {
    const links = [
      { id: 'h', kind: 'header', text: smiles(61) },
      link,
      ...Array.from({ length: 25 }, (_, i) => ({ id: `t${i}`, kind: 'text', text: `${i}` })),
      { id: 'bad', kind: 'quote', text: 'x' },
    ] as CardData['links'];
    const read = readLinks(links);
    expect(read[0]).toEqual({ id: 'h', kind: 'header', text: smiles(60) });
    expect(read[1]).toBe(link);
    expect(read).toHaveLength(21);
  });
});

describe('featured link', () => {
  const id = (n: number) => `bbbbbbbb00004000800000000000000${n}`;
  const site = {
    odinId: 'frodo.dotyou.cloud',
    links: [
      { id: id(3), text: 'Shire Weekly', target: 'https://shire.example/weekly' },
      { id: id(4), text: 'Bree Times', target: 'https://bree.example/times' },
    ],
    socials: [],
    posts: [],
  } as unknown as CardData;
  const featured = (fields: Record<string, unknown>) =>
    applyFields(site, { fields }, {})
      .links.filter((link) => 'featured' in link && link.featured)
      .map((link) => link.id);

  it('marks the link fields.featured names, by its dashed or dashless id', () => {
    expect(featured({ featured: 'bbbbbbbb-0000-4000-8000-000000000004' })).toEqual([id(4)]);
    expect(featured({ featured: id(3).toUpperCase() })).toEqual([id(3)]);
  });

  it('marks nothing when unset, not a string, or naming no link', () => {
    expect(featured({})).toEqual([]);
    expect(featured({ featured: 4 })).toEqual([]);
    expect(featured({ featured: 'bbbbbbbb-0000-4000-8000-000000000009' })).toEqual([]);
  });

  it('keeps the order: featured is not a place in the list', () => {
    expect(
      applyFields(site, { fields: { featured: id(4) } }, {}).links.map((link) => link.id)
    ).toEqual([id(3), id(4)]);
  });

  it('a hidden featured link stays hidden', () => {
    expect(featured({ featured: id(4), hidden: [id(4)] })).toEqual([]);
  });
});

describe('image reference', () => {
  it('reads { fileId, key } strings and drops anything else', () => {
    expect(readImageRef({ fileId: 'f', key: 'lnk_thm0' })).toEqual({
      fileId: 'f',
      key: 'lnk_thm0',
    });
    for (const raw of [
      { fileId: 'f' },
      { key: 'k' },
      { fileId: 1, key: 'k' },
      'f',
      null,
      undefined,
    ])
      expect(readImageRef(raw)).toBeUndefined();
  });
});

describe('button colours', () => {
  const COLOUR = '#C0FFEE';
  const TEXT = '#BADA55';
  // Each block's own fallbacks, as Blocks.tsx and LinksParts.tsx draw them
  const LOOKS = {
    boxed: { bg: 'var(--card-surface)', ink: 'var(--card-surface-ink)' },
    button: { bg: 'var(--card-ink)', ink: 'var(--card-ground)' },
  };
  const BACKGROUNDS: Record<string, object> = {
    plain: { background: 'none' },
    pattern: { background: 'circles', backdrop: { strength: 'bold' } },
    gradient: { background: 'gradient', backdrop: { from: '#223344', to: '#445566' } },
    darkWallpaper: { background: 'wallpaper', backdrop: { id: 'pool' } },
    lightWallpaper: { background: 'wallpaper', backdrop: { id: 'paper' } },
    photo: { background: 'photo', backdrop: { source: 'photo' } },
  };
  // Only a var() whose fallback has no var() left in it is resolved, so this runs inside out
  const resolve = (vars: Record<string, string>, expr: string) => {
    let out = expr;
    for (let i = 0; i < 4; i++)
      out = out.replace(
        /var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
        (_, name, fallback) => vars[name] ?? fallback
      );
    return out.toUpperCase();
  };
  const shown = (layout: keyof typeof CARD_PRESETS, overrides: object) => {
    const vars = cardVars(applyOverrides(CARD_PRESETS[layout], overrides)) as Record<
      string,
      string
    >;
    return (look: keyof typeof LOOKS) => ({
      bg: resolve(vars, `var(--card-button-bg, ${LOOKS[look].bg})`),
      ink: resolve(vars, `var(--card-button-ink, ${LOOKS[look].ink})`),
      ring: resolve(vars, 'var(--card-button-ring, none)'),
      blur: vars['--card-button-blur'],
    });
  };

  it('reads the two colours as #rrggbb and drops anything else', () => {
    expect(
      applyOverrides(board, { buttons: { colour: COLOUR, textColour: 'red' } }).buttons
    ).toEqual({ colour: COLOUR });
    expect(applyOverrides(board, { buttons: { colour: 3 } })).toEqual(board);
  });

  for (const layout of ['links', 'board', 'collage', 'dossier', 'poster'] as const)
    for (const [name, background] of Object.entries(BACKGROUNDS))
      for (const look of ['boxed', 'button'] as const)
        it(`paints ${layout} ${look} buttons over a ${name} background in the owner's colours`, () => {
          const colours = { colour: COLOUR, textColour: TEXT };
          for (const fill of [undefined, 'solid'])
            expect(
              shown(layout, { ...background, buttons: { ...colours, fill } })(look)
            ).toMatchObject({
              bg: COLOUR,
              ink: TEXT,
            });

          const glass = shown(layout, { ...background, buttons: { ...colours, fill: 'glass' } })(
            look
          );
          expect(glass.bg).toContain(COLOUR);
          expect(glass.bg).not.toBe(COLOUR);
          expect(glass.blur).toBeDefined();
          expect(glass.ink).toBe(TEXT);

          const outline = shown(layout, {
            ...background,
            buttons: { colour: COLOUR, fill: 'outline' },
          })(look);
          expect(outline.ring).toContain(COLOUR);
          expect(outline.bg).not.toContain(COLOUR);
          expect(outline.ink).toBe(COLOUR);
          expect(
            shown(layout, { ...background, buttons: { ...colours, fill: 'outline' } })(look).ink
          ).toBe(TEXT);
        });

  it('gives a colour set without a text colour black or white text, whichever reads on it', () => {
    const ink = (colour: string, fill?: string) =>
      (cardVars(applyOverrides(board, { buttons: { colour, fill } })) as Record<string, string>)[
        '--card-button-ink'
      ];
    expect(ink('#202020')).toBe('#FFFFFF');
    expect(ink('#F2F2F2', 'glass')).toBe('#000000');
    // white reads on #3366FF itself, not on its 55% frost over collage's light ground
    const collage = (fill?: string) =>
      (
        cardVars(
          applyOverrides(CARD_PRESETS.collage, { buttons: { colour: '#3366FF', fill } })
        ) as Record<string, string>
      )['--card-button-ink'];
    expect(collage()).toBe('#FFFFFF');
    expect(collage('glass')).toBe('#000000');
    expect(ink('#F2F2F2', 'outline')).toBe('#F2F2F2');
  });

  it('gives the hard shadow and a tile subtitle the owner text colour, so neither vanishes on the colour', () => {
    const vars = cardVars(
      applyOverrides(board, {
        buttons: { colour: '#141414', textColour: '#F0F0F0', shadow: 'hard' },
      })
    ) as Record<string, string>;
    expect(vars['--card-button-edge']).toBe('#F0F0F0');
    expect(vars['--card-button-muted']).toBe('color-mix(in srgb, #F0F0F0 70%, transparent)');
  });

  it('leaves a card without them as it was, palette surfaces and backdrop included', () => {
    const palette = { surface: COLOUR, surfaceInk: TEXT };
    for (const background of Object.values(BACKGROUNDS))
      for (const fill of ['solid', 'glass', 'outline'])
        expect(
          cardVars(applyOverrides(board, { palette, ...background, buttons: { fill } }))
        ).toEqual(
          cardVars(applyOverrides(board, { palette, ...background, buttons: { fill, colour: 3 } }))
        );
  });
});
