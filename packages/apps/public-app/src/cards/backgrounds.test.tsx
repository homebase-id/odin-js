import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardPage } from './CardPage';
import { toCardData } from './toCardData';
import { BACKDROP_KINDS, BACKGROUNDS, type LayoutId } from './CardDesign';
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

  it('a strength on no pattern does nothing', () => {
    expect(
      applyOverrides(CARD_PRESETS.links, { background: 'none', backdrop: { strength: 'bold' } })
    ).toEqual(applyOverrides(CARD_PRESETS.links, { background: 'none' }));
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
