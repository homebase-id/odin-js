import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardPage } from './CardPage';
import { toCardData } from './toCardData';
import {
  BACKDROP_KINDS,
  BACKGROUNDS,
  cardVars,
  STATEMENT_PATTERNS,
  type LayoutId,
} from './CardDesign';
import { contrast, contrastOf, flatten, toHex, toHsl, type Rgb } from './colour';
import { opacityOf, readableDims, statementShade, veiled, WALLPAPER_TEXT } from './parts/backdrop';
import { WALLPAPERS } from './wallpapers';
import { readFileSync, statSync } from 'node:fs';
import backgroundsRaw from './__fixtures__/backgrounds.json?raw';

/*
 * __fixtures__/backgrounds.json is written by chat-kmp (CardDesignMatrixGoldenTest.backgrounds): the backgrounds
 * each design offers in the editor, and an override for every gradient direction, photo dim and pattern strength.
 */

const Icon = () => null;
vi.mock('@homebase-id/common-app', () => ({
  HOME_ROOT_PATH: '/home/',
  t: (text: string) => text,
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

type Sample = {
  background: string;
  backdrop?: Record<string, string>;
};
const fixture = JSON.parse(backgroundsRaw) as {
  variants: Record<LayoutId, string[]>;
  samples: Sample[];
  wallpapers: { id: string; tone: string; average: string; extreme: string; dims: string[] }[];
};

const PHOTO = 'data:image/png;base64,UFJPRklMRQ==';
const HEADER = 'data:image/png;base64,SEVBREVS';
const OWN = 'data:image/jpeg;base64,T1dO';
const data = toCardData(
  {
    odinId: 'frodo.dotyou.cloud',
    firstName: 'Frodo',
    photo: { src: PHOTO },
    header: { src: HEADER },
    own: { src: OWN },
  },
  () => undefined
);
const noImages = toCardData({ odinId: 'frodo.dotyou.cloud', firstName: 'Frodo' }, () => undefined);

const draw = (layout: LayoutId, overrides: unknown, wide = false, card = data) => {
  const design = applyOverrides(CARD_PRESETS[layout], overrides);
  return renderToStaticMarkup(
    <MemoryRouter>
      {wide ? (
        <CardPage design={design} data={card} />
      ) : (
        <HomebaseCard design={design} data={card} />
      )}
    </MemoryRouter>
  );
};

const gradients = fixture.samples.filter((s) => s.background === 'gradient');
const photos = fixture.samples.filter((s) => s.background === 'photo');
const patterns = fixture.samples.filter((s) => s.backdrop?.strength);
const wallpapers = fixture.samples.filter((s) => s.background === 'wallpaper');

describe('backgrounds chat-kmp offers', () => {
  it('every design offers only what the web draws, poster no backdrop', () => {
    for (const [layout, variants] of Object.entries(fixture.variants)) {
      const ownArt = CARD_PRESETS[layout as LayoutId].ground.art;
      for (const id of variants)
        expect(
          [...BACKGROUNDS, ...BACKDROP_KINDS, ownArt].includes(id as never),
          `${layout}: ${id}`
        ).toBe(true);
      expect(variants.some((id) => (BACKDROP_KINDS as readonly string[]).includes(id))).toBe(
        layout !== 'poster'
      );
    }
  });

  it('covers every direction, dim and strength', () => {
    expect(gradients.map((s) => s.backdrop?.direction)).toEqual([
      'down',
      'diagonal',
      'across',
      'glow',
    ]);
    expect(photos.map((s) => s.backdrop?.dim)).toEqual(['light', 'medium', 'strong']);
    expect(patterns.map((s) => s.backdrop?.strength)).toEqual(['medium', 'bold']);
    expect(wallpapers.map((s) => s.backdrop?.dim)).toEqual(['light', 'medium', 'strong']);
  });
});

describe('gradient', () => {
  it.each(gradients.map((s) => [s.backdrop!.direction, s] as const))(
    '%s draws both colours on card and page, and starts the ground there',
    (direction, sample) => {
      const { from, to } = sample.backdrop!;
      const design = applyOverrides(CARD_PRESETS.links, sample);
      expect(design.backdrop).toEqual({ kind: 'gradient', from, to, direction });
      expect(design.palette.ground).toBe(direction === 'glow' ? to : from);
      expect(design.palette.ink).toBe(CARD_PRESETS.links.palette.ink);
      for (const wide of [false, true]) {
        const html = draw('links', sample, wide);
        expect(html).toContain(direction === 'glow' ? 'radial-gradient' : 'linear-gradient');
        expect(html).toContain(from);
        expect(html).toContain(to);
      }
    }
  );

  it('needs both colours; a direction it does not know is down', () => {
    expect(
      applyOverrides(CARD_PRESETS.links, { background: 'gradient', backdrop: { from: '#112233' } })
    ).toEqual(CARD_PRESETS.links);
    const sample = {
      background: 'gradient',
      backdrop: { ...gradients[0].backdrop, direction: 'spiral' },
    };
    expect(applyOverrides(CARD_PRESETS.links, sample).backdrop).toMatchObject({
      direction: 'down',
    });
  });
});

describe('gradient noise and animate', () => {
  const GRAIN = 'mix-blend-soft-light';
  const with_ = (backdrop: Record<string, unknown>) => ({
    background: 'gradient',
    backdrop: { ...gradients[0].backdrop, ...backdrop },
  });
  const LAYOUTS = ['links', 'board', 'collage', 'dossier'] as const;

  it.each(LAYOUTS)('%s draws a still grain and a drifting gradient on card and page', (layout) => {
    for (const wide of [false, true]) {
      const noise = draw(layout, with_({ noise: true }), wide);
      expect(noise).toContain(GRAIN);
      expect(noise).toContain('feTurbulence');
      expect(noise).not.toContain('card-drift');
      const animate = draw(layout, with_({ animate: true }), wide);
      expect(animate).toContain('card-drift');
      expect(animate).not.toContain(GRAIN);
      const both = draw(layout, with_({ noise: true, animate: true }), wide);
      expect(both).toMatch(
        /class="card-drift"[^>]*><\/div><div class="absolute inset-0 mix-blend-soft-light"/
      );
    }
  });

  it('absent, false or not a boolean draws the gradient as before', () => {
    const plain = applyOverrides(CARD_PRESETS.links, gradients[0]).backdrop;
    expect(Object.keys(plain!).sort()).toEqual(['direction', 'from', 'kind', 'to']);
    for (const flags of [{ noise: false, animate: false }, { noise: 'true', animate: 1 }])
      for (const wide of [false, true]) {
        expect(applyOverrides(CARD_PRESETS.links, with_(flags)).backdrop).toStrictEqual(plain);
        expect(draw('links', with_(flags), wide)).toBe(draw('links', gradients[0], wide));
      }
  });

  it('is ignored on photo, wallpaper and pattern backgrounds', () => {
    const flags = { noise: true, animate: true };
    for (const sample of [photos[0], wallpapers[0], patterns[0]]) {
      const html = draw('links', { ...sample, backdrop: { ...sample.backdrop, ...flags } });
      expect(html).toBe(draw('links', sample));
    }
  });

  it('stands still under prefers-reduced-motion', () => {
    const css = readFileSync(new URL('./parts/drift.css', import.meta.url), 'utf8');
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/);
    expect(motion?.[1]).toContain('animation: card-drift');
    expect(css.replace(motion![0], '')).not.toMatch(/animation:|right: -100%/);
  });
});

describe('gradient mesh', () => {
  const STOPS = ['#C8B6FF', '#FFC8DD', '#FFAFCC', '#FFD6A5'];
  const mesh = (backdrop: Record<string, unknown>) => ({
    background: 'gradient',
    backdrop: { ...gradients[0].backdrop, ...backdrop },
  });
  const radials = (html: string) => html.match(/radial-gradient\(\d/g)?.length ?? 0;
  const DIRECTIONS = ['down', 'diagonal', 'across', 'glow'] as const;

  it.each(DIRECTIONS)('%s blends every stop under glows of all but the first', (direction) => {
    for (const stops of [STOPS, STOPS.slice(0, 3)]) {
      const base = direction === 'glow' ? 1 : 0;
      const html = draw('links', mesh({ direction, stops }));
      expect(radials(html)).toBe(base + stops.length - 1);
      for (const c of stops) expect(html).toContain(c);
      expect(radials(draw('links', mesh({ direction })))).toBe(base);
    }
  });

  it('places the glows differently in each direction', () => {
    const glows = DIRECTIONS.map((direction) =>
      [...draw('links', mesh({ direction, stops: STOPS })).matchAll(/at (\d+% \d+%)/g)]
        .map((m) => m[1])
        .join()
    );
    expect(new Set(glows).size).toBe(DIRECTIONS.length);
  });

  it('drifts and takes the grain as a whole', () => {
    const html = draw('links', mesh({ stops: STOPS, noise: true, animate: true }), true);
    expect(html).toMatch(
      /class="card-drift" style="background-image:(radial-gradient[^;"]*){3}linear-gradient/
    );
    expect(html).toContain('mix-blend-soft-light');
  });

  it('drops stops of another length or with a bad colour, drawing from and to', () => {
    const plain = applyOverrides(CARD_PRESETS.links, gradients[0]).backdrop;
    for (const stops of [
      STOPS.slice(0, 2),
      [...STOPS, '#000000'],
      ['#C8B6FF', '#FFC8DD', 'pink'],
      ['#C8B6FF', '#FFC8DD', '#FFF'],
      '#C8B6FF,#FFC8DD,#FFD6A5',
    ]) {
      expect(applyOverrides(CARD_PRESETS.links, mesh({ stops })).backdrop).toStrictEqual(plain);
      expect(draw('links', mesh({ stops }))).toBe(draw('links', gradients[0]));
    }
  });

  it('grounds the page in the first stop drawn (glow: the last), whatever from and to say', () => {
    const ground = (direction: string) =>
      applyOverrides(
        CARD_PRESETS.links,
        mesh({ direction, from: '#000000', to: '#FFFFFF', stops: STOPS })
      ).palette.ground;
    expect(ground('down')).toBe(STOPS[0]);
    expect(ground('glow')).toBe(STOPS[3]);
  });

  it('keeps socials at 3:1 on every stop, not only the first and last', () => {
    const overrides = (stops?: string[]) => ({
      palette: { accent: '#FFFFFF', ink: '#111111' },
      ...mesh({ from: '#1A1A40', to: '#202050', stops }),
    });
    const vars = (stops?: string[]) =>
      cardVars(applyOverrides(CARD_PRESETS.links, overrides(stops))) as Record<string, string>;
    expect(vars()['--card-socials']).toBe('#FFFFFF');
    expect(vars(['#1A1A40', '#FFF4E0', '#202050'])['--card-socials']).toBe('#111111');
  });
});

describe('photo', () => {
  it.each(photos.map((s) => [s.backdrop!.dim, s] as const))(
    '%s: the chosen photo, centre-cropped and dimmed, under white text',
    (dim, sample) => {
      const src = sample.backdrop!.source === 'header' ? HEADER : PHOTO;
      for (const wide of [false, true]) {
        const html = draw('dossier', sample, wide);
        expect(html).toContain(src);
        expect(html).toContain('object-cover');
        expect(html).toContain(`rgba(0,0,0,${{ light: 0.25, medium: 0.45, strong: 0.65 }[dim]})`);
      }
      expect(applyOverrides(CARD_PRESETS.dossier, sample).palette.ink).toBe('#FFFFFF');
    }
  );

  it('with no such image the dark ground and white text still read', () => {
    const html = draw('links', photos[0], false, noImages);
    expect(html).not.toContain('<img');
    expect(html).toContain('--card-ground:#141414');
    expect(html).toContain('--card-ink:#FFFFFF');
  });

  it('drops the preset art, so the photo is all there is behind', () => {
    expect(applyOverrides(CARD_PRESETS.board, photos[0]).ground.art).toBeUndefined();
  });

  it('a gradient drops the preset art too', () => {
    expect(applyOverrides(CARD_PRESETS.board, gradients[0]).ground.art).toBeUndefined();
    expect(draw('board', gradients[0])).not.toContain('<circle cx="-20" cy="150"');
    expect(draw('board', gradients[0], true)).not.toContain('<circle cx="120" cy="170"');
  });
});

describe('own photo', () => {
  it("draws the card's own photo as the backdrop; without it, the dark ground alone", () => {
    const sample = { background: 'photo', backdrop: { source: 'own' } };
    expect(draw('dossier', sample)).toContain(OWN);
    const html = draw('links', sample, false, noImages);
    expect(html).not.toContain('<img');
    expect(html).toContain('--card-ground:#141414');
  });
});

describe('wallpaper', () => {
  const assets = new URL('../../public/cards/wallpapers/', import.meta.url);

  it('ships what chat-kmp offers, with the dims chat-kmp offers', () => {
    expect(
      WALLPAPERS.map(({ id, tone, average, extreme }) => ({ id, tone, average, extreme }))
    ).toEqual(
      fixture.wallpapers.map(({ id, tone, average, extreme }) => ({ id, tone, average, extreme }))
    );
    for (const w of WALLPAPERS)
      expect(readableDims(w), w.id).toEqual(fixture.wallpapers.find((f) => f.id === w.id)?.dims);
  });

  it('every image is served, at most 150 KB, and listed CC0 in the manifest', () => {
    const manifest = JSON.parse(readFileSync(new URL('manifest.json', assets), 'utf8')) as {
      id: string;
      licence: string;
      source: string;
    }[];
    expect(manifest.map((m) => m.id)).toEqual(WALLPAPERS.map((w) => w.id));
    for (const w of WALLPAPERS) {
      expect(statSync(new URL(`${w.id}.webp`, assets)).size, w.id).toBeLessThanOrEqual(150 * 1024);
      expect(manifest.find((m) => m.id === w.id)).toMatchObject({ licence: 'CC0 1.0' });
    }
  });

  it.each(WALLPAPERS.map((w) => [w.id, w] as const))(
    '%s keeps ink and muted at 4.5:1 on its worst block and its ground, at every dim it shows',
    (id, w) => {
      expect(readableDims(w)).toContain('strong');
      for (const dim of ['light', 'medium', 'strong']) {
        const design = applyOverrides(CARD_PRESETS.links, {
          background: 'wallpaper',
          backdrop: { id, dim },
        });
        const { backdrop } = design;
        if (backdrop?.kind !== 'wallpaper') throw new Error(`${id} ${dim}: no wallpaper`);
        const shown = backdrop.dim;
        expect(readableDims(w)).toContain(shown);
        const { ink, muted } = design.palette;
        expect({ ink, muted }).toEqual(WALLPAPER_TEXT[w.tone]);
        for (const under of [
          veiled(w, shown, w.extreme),
          flatten(design.palette.ground, [0, 0, 0]),
        ])
          for (const text of [ink, muted])
            expect(contrast(flatten(text, under), under)).toBeGreaterThanOrEqual(4.5);
      }
    }
  );

  it('draws the image under its veil on card and page; a dim too light shows the next', () => {
    const [light, medium] = wallpapers;
    for (const wide of [false, true]) {
      const html = draw('links', light, wide);
      expect(html).toContain('/cards/wallpapers/pool.webp');
      expect(html).toContain('object-cover');
      expect(html).toContain('rgba(0,0,0,0.45)');
      expect(html).toBe(draw('links', medium, wide));
    }
    expect(draw('links', { background: 'wallpaper', backdrop: { id: 'paper' } })).toContain(
      'rgba(255,255,255,0.45)'
    );
  });

  const darkWallpapers = WALLPAPERS.filter((w) => w.tone === 'dark');
  const onWallpaper = (layout: 'links' | 'collage', id: string) =>
    applyOverrides(CARD_PRESETS[layout], { background: 'wallpaper', backdrop: { id } });

  it('a dark one takes the photo glass, so muted reads on a surface', () => {
    const photo = applyOverrides(CARD_PRESETS.links, photos[1]).palette;
    for (const layout of ['links', 'collage'] as const)
      for (const w of darkWallpapers) {
        const { palette, ground } = onWallpaper(layout, w.id);
        expect(palette, w.id).toMatchObject({
          surface: photo.surface,
          surfaceInk: photo.surfaceInk,
        });
        expect(ground.art).toBeUndefined();
        const under = flatten(palette.surface, flatten(palette.ground, [0, 0, 0]));
        expect(contrast(flatten(palette.muted, under), under), w.id).toBeGreaterThanOrEqual(4);
      }
  });

  it('a dark one never draws the accent in the surface colour; a dull accent takes a lighter shade of its hue', () => {
    for (const layout of ['links', 'collage'] as const)
      for (const w of darkWallpapers) {
        const { palette } = onWallpaper(layout, w.id);
        expect(palette.accent, w.id).not.toBe(palette.surface);
        expect(contrastOf(palette.accent, palette.ground), w.id).toBeGreaterThanOrEqual(3);
      }
    expect(onWallpaper('collage', 'pool').palette.accent).toBe('#E0AC9D');
    expect(
      applyOverrides(CARD_PRESETS.links, { ...wallpapers[1], palette: { accent: '#F2B84B' } })
        .palette.accent
    ).toBe('#F2B84B');
  });

  it('a light one keeps the palette surfaces and darkens a faint accent', () => {
    expect(onWallpaper('links', 'paper').palette).toEqual({
      ground: '#EFEFEC',
      ink: '#141414',
      muted: 'rgba(20,20,20,0.8)',
      accent: '#1A66D6',
      surface: '#FFFFFF',
      surfaceInk: '#1B1F24',
    });
    expect(onWallpaper('collage', 'sage').palette).toEqual({
      ground: '#ECF0E7',
      ink: '#141414',
      muted: 'rgba(20,20,20,0.8)',
      accent: '#B4553A',
      surface: '#FFFFFF',
      surfaceInk: '#3A2E22',
    });
    expect(
      applyOverrides(CARD_PRESETS.links, {
        background: 'wallpaper',
        backdrop: { id: 'paper' },
        palette: { accent: '#F4F4F4' },
      }).palette.accent
    ).toBe('#848484');
  });

  it('an unknown or missing id keeps the preset', () => {
    for (const backdrop of [{ id: 'moon' }, { dim: 'strong' }, undefined])
      expect(applyOverrides(CARD_PRESETS.links, { background: 'wallpaper', backdrop })).toEqual(
        CARD_PRESETS.links
      );
  });
});

describe('poster', () => {
  it('ignores gradient, photo and wallpaper: its ground is already a photo', () => {
    for (const sample of [...gradients, ...photos, ...wallpapers])
      expect(applyOverrides(CARD_PRESETS.poster, sample)).toEqual(CARD_PRESETS.poster);
  });
});

describe('pattern strength', () => {
  const opacity = (overrides: unknown) =>
    Number(/opacity:([0-9.]+)/.exec(draw('links', overrides))?.[1]);

  it('subtle is the readable default; medium and bold draw stronger', () => {
    const subtle = opacity({ background: 'dots' });
    expect(opacity({ background: 'dots', backdrop: { strength: 'subtle' } })).toBe(subtle);
    const [medium, bold] = patterns.map(opacity);
    expect(medium).toBeGreaterThan(subtle);
    expect(bold).toBeGreaterThan(medium);
  });

  it('medium and bold fade out behind the header; subtle needs no fade', () => {
    expect(draw('links', { background: 'dots' })).not.toContain('mask-image');
    for (const sample of patterns) expect(draw('links', sample)).toContain('mask-image');
  });

  it('a number between the names draws between them', () => {
    const at = (strength: unknown) => opacity({ background: 'dots', backdrop: { strength } });
    expect(at(0.8)).toBe(0.28);
    expect(at(0.45)).toBeGreaterThan(at('subtle'));
    expect(at(0.45)).toBeLessThan(at('medium'));
    expect(at(0.15)).toBeLessThan(at('subtle'));
    expect(at(0.15)).toBeGreaterThan(0);
  });

  it('the names draw as they always have, and as their numbers', () => {
    const markup = (strength?: unknown) =>
      draw('links', { background: 'dots', backdrop: { strength } });
    expect(markup('medium')).toContain('opacity:0.16');
    expect(markup('bold')).toContain('opacity:0.4;');
    expect(markup('subtle')).toBe(markup());
    expect(markup(0.3)).toBe(markup('subtle'));
    expect(markup(0.6)).toBe(markup('medium'));
    expect(markup(1)).toBe(markup('bold'));
  });

  it('clamps a number to 0.1..1 and rounds it to 2 decimals', () => {
    const strength = (value: unknown) =>
      applyOverrides(CARD_PRESETS.links, { background: 'dots', backdrop: { strength: value } })
        .patternStrength;
    expect(strength(5)).toBe(1);
    expect(strength(0)).toBe(0.1);
    expect(strength(-1)).toBe(0.1);
    expect(strength(0.05)).toBe(0.1);
    expect(strength(0.333)).toBe(0.33);
  });

  it.each(['loud', '0.5', null, Infinity, NaN, true, {}])('%s keeps the default', (value) => {
    expect(draw('links', { background: 'dots', backdrop: { strength: value } })).toBe(
      draw('links', { background: 'dots' })
    );
  });

  it('fades behind the header above subtle', () => {
    const fades = (strength: number) =>
      draw('links', { background: 'dots', backdrop: { strength } }).includes('mask-image');
    expect(fades(0.3)).toBe(false);
    expect(fades(0.31)).toBe(true);
  });

  it('a strength on no pattern does nothing', () => {
    expect(
      applyOverrides(CARD_PRESETS.links, { background: 'none', backdrop: { strength: 'bold' } })
    ).toEqual(applyOverrides(CARD_PRESETS.links, { background: 'none' }));
  });
});

describe('pattern colour', () => {
  const dots = (backdrop: object) => draw('links', { background: 'dots', backdrop });

  it('draws line art in the colour, at the strength', () => {
    const markup = dots({ colour: '#3D5AFE', strength: 0.8 });
    expect(markup).toContain('color:rgb(61,90,254)');
    expect(markup).toContain('opacity:0.28');
  });

  it.each(STATEMENT_PATTERNS)('draws %s in the colour', (background) => {
    expect(draw('links', { background, backdrop: { colour: '#3D5AFE' } })).toContain(
      'color:rgb(61,90,254)'
    );
  });

  it.each(['red', '#12345', '#1234567', 123, null])('drops %s', (colour) => {
    expect(dots({ colour, strength: 'medium' })).toBe(dots({ strength: 'medium' }));
  });

  it('is ignored on no pattern and on the other backdrops', () => {
    for (const background of ['none', 'gradient', 'photo', 'default'])
      expect(
        applyOverrides(CARD_PRESETS.links, { background, backdrop: { colour: '#3D5AFE' } })
          .patternColour
      ).toBeUndefined();
  });

  it('subtle keeps text at AA over the colour, not the accent', () => {
    const palette = { ground: '#000000', ink: '#777777', muted: '#777777', accent: '#FFFFFF' };
    const at = (backdrop: object) =>
      opacityOf(applyOverrides(CARD_PRESETS.links, { background: 'dots', palette, backdrop }));
    expect(at({ colour: '#000000' })).toBe(0.06);
    expect(at({})).toBeLessThan(0.06);
  });

  it('a statement pattern plates the text only if the ink fails on the colour', () => {
    const palette = { ground: '#E8A145', ink: '#141414' };
    const vars = (backdrop: object) =>
      cardVars(applyOverrides(CARD_PRESETS.links, { background: 'bold-blobs', palette, backdrop }));
    expect(vars({})).toHaveProperty('--card-text-plate');
    expect(vars({ colour: '#F5C77E' })).not.toHaveProperty('--card-text-plate');
    expect(vars({ colour: '#202020' })).toHaveProperty('--card-text-plate');
  });
});

describe('statement patterns', () => {
  const vars = (overrides: unknown) =>
    cardVars(applyOverrides(CARD_PRESETS.links, overrides)) as Record<string, string>;

  it.each(STATEMENT_PATTERNS)(
    '%s is read, bold by default, drops the preset art and sets muted text in the ink',
    (background) => {
      const design = applyOverrides(CARD_PRESETS.board, { background });
      expect(design.background).toBe(background);
      expect(design.patternStrength).toBe(1);
      expect(design.ground.art).toBeUndefined();
      expect(design.palette.muted).toBe(design.palette.ink);
    }
  );

  it.each(STATEMENT_PATTERNS)('%s follows the strength, whole at bold', (background) => {
    const opacity = (strength?: string) =>
      opacityOf(applyOverrides(CARD_PRESETS.board, { background, backdrop: { strength } }));
    expect(opacity()).toBe(1);
    expect(opacity('bold')).toBe(1);
    expect(opacity('medium')).toBeLessThan(1);
    expect(opacity('subtle')).toBeLessThan(opacity('medium'));
  });

  it.each(STATEMENT_PATTERNS)('%s takes a number as its opacity', (background) => {
    const opacity = (strength: unknown) =>
      opacityOf(applyOverrides(CARD_PRESETS.board, { background, backdrop: { strength } }));
    expect(opacity(0.45)).toBe(0.45);
    expect(opacity(0.6)).toBe(opacity('medium'));
    expect(opacity(0)).toBe(0.1);
  });

  it('a toned-down pattern plates the text only if the ink fails on the shade as drawn', () => {
    const palette = { ground: '#E8A145', ink: '#141414' };
    expect(vars({ background: 'bold-blobs', palette })).toHaveProperty('--card-text-plate');
    expect(
      vars({ background: 'bold-blobs', palette, backdrop: { strength: 'subtle' } })
    ).not.toHaveProperty('--card-text-plate');
  });

  it('the line-art patterns keep their muted colour', () => {
    const design = applyOverrides(CARD_PRESETS.board, { background: 'dots' });
    expect(design.palette.muted).toBe(CARD_PRESETS.board.palette.muted);
  });

  it('an older reader that lacks the id keeps the preset', () => {
    expect(applyOverrides(CARD_PRESETS.links, { background: 'polka-camo' })).toEqual(
      CARD_PRESETS.links
    );
  });

  it('shade the ground darker on a light ground and lighter on a dark one', () => {
    expect(statementShade('#FFFFFF')).toEqual([178.5, 178.5, 178.5]);
    expect(statementShade('#000000')).toEqual([76.5, 76.5, 76.5]);
    const orange: Rgb = [232, 161, 69];
    const shade = statementShade('#E8A145');
    expect(shade.every((v, i) => v < orange[i])).toBe(true);
    expect(contrast(shade, orange)).toBeGreaterThan(1.5);
  });

  it('draw whole across the card, the header included', () => {
    for (const ink of ['#000000', '#141414']) {
      const overrides = { background: 'soft-dots', palette: { ground: '#E8A145', ink } };
      expect(opacityOf(applyOverrides(CARD_PRESETS.links, overrides))).toBe(1);
      const html = draw('links', overrides);
      expect(html).toContain('color:rgb(162,113,48)');
      expect(html).not.toContain('mask-image');
    }
  });

  it('plate the text only when the ink cannot read on the shade', () => {
    expect(
      vars({ background: 'bold-blobs', palette: { ground: '#E8A145', ink: '#000000' } })
    ).not.toHaveProperty('--card-text-plate');
    expect(
      vars({ background: 'bold-blobs', palette: { ground: '#E8A145', ink: '#141414' } })
    ).toHaveProperty('--card-text-plate');
    expect(
      vars({ background: 'dots', palette: { ground: '#E8A145', ink: '#141414' } })
    ).not.toHaveProperty('--card-text-plate');
  });

  it('back the socials only when they cannot read on the shade', () => {
    const palette = { ground: '#787878', ink: '#000000', accent: '#787878' };
    expect(vars({ background: 'halftone-camo', palette })).toHaveProperty('--card-socials-backing');
    expect(
      vars({ background: 'halftone-camo', palette: { ...palette, ground: '#E8A145' } })
    ).not.toHaveProperty('--card-socials-backing');
  });
});

describe('older and newer values', () => {
  it('a kind or shape this reader does not know keeps the preset', () => {
    for (const background of ['video', { kind: 'gradient' }, 'colour'])
      expect(
        applyOverrides(CARD_PRESETS.links, {
          background,
          backdrop: { from: '#112233', to: '#445566' },
        })
      ).toEqual(CARD_PRESETS.links);
  });

  it('photo keeps an accent that reads on its ground and lightens one that does not', () => {
    const photo = (accent: string) =>
      applyOverrides(CARD_PRESETS.links, { background: 'photo', palette: { accent } }).palette
        .accent;
    expect(photo('#F2B84B')).toBe('#F2B84B');
    expect(photo('#1B1F24')).toBe('#566373');
  });
});

describe('an accent that does not read on a photo or wallpaper', () => {
  const hue = (c: string) => toHsl(flatten(c, [0, 0, 0]))[0];
  const keepsHue = (accent: string, overrides: object) => {
    const { palette } = applyOverrides(CARD_PRESETS.cover, { ...overrides, palette: { accent } });
    expect(contrastOf(accent, palette.ground)).toBeLessThan(3);
    expect(contrastOf(palette.accent, palette.ground)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(hue(palette.accent) - hue(accent))).toBeLessThanOrEqual(3);
  };

  it('takes the nearest shade of its hue that reads on a photo', () =>
    keepsHue('#8A2A10', { background: 'photo', backdrop: { source: 'photo' } }));

  it('takes the nearest shade of its hue that reads on a dark wallpaper', () =>
    keepsHue('#8A2A10', { background: 'wallpaper', backdrop: { id: 'pool' } }));

  it('takes the nearest shade of its hue that reads on a light wallpaper', () =>
    keepsHue('#FF9A7A', { background: 'wallpaper', backdrop: { id: 'paper' } }));

  it('reaches 3:1 on the wallpaper block furthest towards the text, as the ink does', () => {
    for (const w of WALLPAPERS) {
      const accent = w.tone === 'dark' ? '#8A2A10' : '#FF9A7A';
      const { palette, backdrop } = applyOverrides(CARD_PRESETS.collage, {
        background: 'wallpaper',
        backdrop: { id: w.id },
        palette: { accent },
      });
      if (contrastOf(accent, palette.ground) >= 3 || backdrop?.kind !== 'wallpaper') continue;
      const worst = toHex(veiled(w, backdrop.dim, w.extreme));
      expect(contrastOf(palette.accent, worst), w.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps an accent that already reads', () =>
    expect(
      applyOverrides(CARD_PRESETS.cover, { background: 'photo', palette: { accent: '#E0401A' } })
        .palette.accent
    ).toBe('#E0401A'));
});

describe('socials', () => {
  const socials = (layout: LayoutId, overrides: unknown) =>
    cardVars(applyOverrides(CARD_PRESETS[layout], overrides)) as Record<string, string>;

  it('keep the accent where it reads on the ground', () => {
    const vars = socials('dossier', {});
    expect(vars['--card-socials']).toBe(CARD_PRESETS.dossier.palette.accent);
    expect(vars['--card-socials-plate']).toBe(CARD_PRESETS.dossier.palette.accent);
  });

  it.each([
    [
      'a gradient',
      'links',
      { background: 'gradient', backdrop: { from: '#7B3FE4', to: '#F06292' } },
    ],
    ['a photo', 'links', photos[1]],
    ['a pattern', 'board', { palette: { ground: '#D8EE9A', ink: '#111111' }, background: 'dots' }],
  ] as const)('take the ink on %s the accent does not read on', (_, layout, overrides) => {
    const design = applyOverrides(CARD_PRESETS[layout], overrides);
    const vars = socials(layout, overrides);
    expect(vars['--card-socials']).toBe(design.palette.ink);
    // the plate goes away from the ink, so it only adds contrast
    expect(contrastOf(vars['--card-socials-plate'], design.palette.ink)).toBeGreaterThan(10);
  });

  it('draw in the chosen colour, not the accent', () => {
    const html = draw('links', { ...photos[1], socials: 'glyphs' }, false, {
      ...data,
      socials: toCardData(
        { odinId: 'frodo.dotyou.cloud', socials: [{ type: 'twitter', username: 'frodo' }] },
        () => undefined
      ).socials,
    });
    expect(html).toContain('text-[color:var(--card-socials)]');
  });
});
