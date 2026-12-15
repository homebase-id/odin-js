import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { HomebaseCard } from './HomebaseCard';
import { CardPage } from './CardPage';
import { toCardData, type AppData } from './toCardData';
import { HEADER_DESIGNS, HEADER_LAYOUTS, type LayoutId } from './CardDesign';
import headersRaw from './__fixtures__/headers.json?raw';

/*
 * __fixtures__/headers.json is written by chat-kmp (CardDesignMatrixGoldenTest.headers): the header layouts each
 * design offers in the editor, and an override for every layout and source.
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

type Sample = { header: { layout: string; source?: string } };
const fixture = JSON.parse(headersRaw) as {
  layouts: Record<LayoutId, string[]>;
  samples: Sample[];
};

const PHOTO = 'data:image/png;base64,UFJPRklMRQ==';
const HEADER = 'data:image/png;base64,SEVBREVS';
const BIO = 'Ring bearer, gardener and walker of long roads.';
const app: AppData = {
  odinId: 'frodo.dotyou.cloud',
  firstName: 'Frodo',
  bio: BIO,
  photo: { src: PHOTO },
  header: { src: HEADER },
};
const card = (data: Partial<AppData> = {}) => toCardData({ ...app, ...data }, () => undefined);

const draw = (layout: LayoutId, overrides: unknown, wide = false, data = card()) => {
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
const LAYOUTS = Object.keys(CARD_PRESETS) as LayoutId[];
const FADE = 'mask-image:linear-gradient(to bottom, #000 30%';
const imgs = (html: string, src: string) => html.split(`src="${src}"`).length - 1;

describe('header layouts chat-kmp offers', () => {
  it('hero and banner only where the web draws them, classic everywhere', () => {
    for (const layout of LAYOUTS)
      expect(fixture.layouts[layout], layout).toEqual(
        HEADER_DESIGNS.includes(layout) ? [...HEADER_LAYOUTS] : ['classic']
      );
  });

  it('covers every layout and source', () => {
    expect(fixture.samples.map((s) => `${s.header.layout}/${s.header.source}`)).toEqual([
      'hero/photo',
      'hero/header',
      'banner/photo',
      'banner/header',
    ]);
  });
});

describe.each(HEADER_DESIGNS.map((layout) => [layout]))('%s', (layout) => {
  it.each(fixture.samples.map((s) => [`${s.header.layout} of the ${s.header.source}`, s] as const))(
    '%s, on the card and the page',
    (_, sample) => {
      const { layout: header, source } = sample.header;
      expect(applyOverrides(CARD_PRESETS[layout], sample).header).toEqual({
        layout: header,
        source,
      });
      for (const wide of [false, true]) {
        const html = draw(layout, sample, wide);
        expect(html).toContain(BIO);
        if (header === 'hero') {
          expect(html).toContain(FADE);
          // the hero is the image; no portrait repeats it
          expect(imgs(html, PHOTO) + imgs(html, HEADER)).toBe(1);
          expect(imgs(html, source === 'header' ? HEADER : PHOTO)).toBe(1);
        } else {
          expect(html).not.toContain(FADE);
          // the strip, then the portrait over it; a strip of the profile photo is blurred
          expect(imgs(html, source === 'header' ? HEADER : PHOTO)).toBe(
            source === 'header' ? 1 : 2
          );
          expect(imgs(html, PHOTO)).toBeGreaterThan(0);
          expect(html.includes('blur-2xl')).toBe(source === 'photo');
        }
      }
    }
  );

  it('without the chosen image it draws the classic header', () => {
    for (const sample of fixture.samples)
      for (const wide of [false, true])
        expect(draw(layout, sample, wide, card({ header: undefined, photo: undefined }))).toBe(
          draw(layout, {}, wide, card({ header: undefined, photo: undefined }))
        );
    const classic = draw(layout, {}, false, card({ header: undefined }));
    expect(
      draw(
        layout,
        { header: { layout: 'banner', source: 'header' } },
        false,
        card({ header: undefined })
      )
    ).toBe(classic);
  });
});

describe('older and newer values', () => {
  it('classic, an unknown layout or a header that is not an object keep the preset', () => {
    for (const header of [
      { layout: 'classic' },
      { layout: 'split' },
      { source: 'header' },
      'hero',
      ['hero'],
    ])
      expect(applyOverrides(CARD_PRESETS.links, { header })).toEqual(CARD_PRESETS.links);
  });

  it('an unknown source is the profile photo', () => {
    expect(
      applyOverrides(CARD_PRESETS.board, { header: { layout: 'hero', source: 'video' } }).header
    ).toEqual({
      layout: 'hero',
      source: 'photo',
    });
  });

  it('designs with their own header ignore it', () => {
    for (const layout of LAYOUTS.filter((l) => !HEADER_DESIGNS.includes(l)))
      for (const sample of fixture.samples)
        expect(applyOverrides(CARD_PRESETS[layout], sample)).toEqual(CARD_PRESETS[layout]);
  });
});

describe('bio under the name', () => {
  it.each(LAYOUTS.map((layout) => [layout]))('%s shows it on the card and the page', (layout) => {
    for (const wide of [false, true]) expect(draw(layout, {}, wide)).toContain(BIO);
  });

  it('is cut by code points, never inside an emoji', () => {
    const bio = `${'a'.repeat(159)}🏔️ and more`;
    const html = draw('board', {}, false, card({ bio }));
    expect(html).toContain(`${'a'.repeat(159)}\u{1F3D4}…`);
    expect(html).not.toContain('\uD83C…');
  });
});

describe('the card\'s own photo', () => {
  const OWN = 'data:image/jpeg;base64,T1dO';

  it('toCardData keeps a data URL and drops any other', () => {
    expect(card({ own: { src: OWN } }).own).toEqual({ src: OWN });
    const dropped: string[] = [];
    const data = toCardData({ ...app, own: { src: 'https://example.com/own.jpg' } }, (reason) =>
      dropped.push(reason)
    );
    expect(data.own).toBeUndefined();
    expect(dropped).toEqual(['own.src is not a data: URL, dropped']);
  });

  it.each(HEADER_DESIGNS.map((layout) => [layout]))('%s draws it as the hero', (layout) => {
    const overrides = { header: { layout: 'hero', source: 'own' } };
    const html = draw(layout, overrides, false, card({ own: { src: OWN } }));
    expect(html).toContain(FADE);
    expect(imgs(html, OWN)).toBe(1);
    expect(draw(layout, overrides)).toBe(draw(layout, {}));
  });
});
