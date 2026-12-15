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
import { contrast, contrastOf, type Rgb } from './colour';
import { opacityOf, statementShade } from './parts/backdrop';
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
};

const PHOTO = 'data:image/png;base64,UFJPRklMRQ==';
const HEADER = 'data:image/png;base64,SEVBREVS';
const data = toCardData(
  {
    odinId: 'frodo.dotyou.cloud',
    firstName: 'Frodo',
    photo: { src: PHOTO },
    header: { src: HEADER },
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

describe('poster', () => {
  it('ignores gradient and photo: its ground is already a photo', () => {
    for (const sample of [...gradients, ...photos])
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

  it('a strength on no pattern does nothing', () => {
    expect(
      applyOverrides(CARD_PRESETS.links, { background: 'none', backdrop: { strength: 'bold' } })
    ).toEqual(applyOverrides(CARD_PRESETS.links, { background: 'none' }));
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
      expect(design.patternStrength).toBe('bold');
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

  it('photo keeps an accent that reads on its ground and swaps one that does not', () => {
    const photo = (accent: string) =>
      applyOverrides(CARD_PRESETS.links, { background: 'photo', palette: { accent } }).palette
        .accent;
    expect(photo('#F2B84B')).toBe('#F2B84B');
    expect(photo('#1B1F24')).toBe('#7FD4E8');
  });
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
