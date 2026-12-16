import { describe, expect, it } from 'vitest';
import { CARD_PRESETS } from '../presets';
import type { CardDesign, CardHeader } from '../CardDesign';
import { WALLPAPERS } from '../wallpapers';
import { bandGradient, bannerFill, dominantColours, plainBand } from './banner';

const design = (source: CardHeader['source'], photo: boolean): CardDesign => ({
  ...CARD_PRESETS.links,
  ground: { ...CARD_PRESETS.links.ground, photo },
  header: { layout: 'banner', source },
});

const both = { photo: { src: 'data:,' }, header: { src: 'data:,' }, own: { src: 'data:,' } };

describe('banner fill', () => {
  it('the cover is drawn as itself, behind a photo or not', () => {
    expect(bannerFill(design('header', false), both)).toBe('image');
    expect(bannerFill(design('header', true), both)).toBe('image');
  });

  it("the card's own photo is drawn as itself, behind a photo or not", () => {
    expect(bannerFill(design('own', false), both)).toBe('image');
    expect(bannerFill(design('own', true), both)).toBe('image');
  });

  it('the profile photo is its colours, or the theme colour over a photo backdrop', () => {
    expect(bannerFill(design('photo', false), both)).toBe('colours');
    expect(bannerFill(design('photo', true), both)).toBe('plain');
  });

  it('a photo or wallpaper backdrop is a photo behind; a gradient is not', () => {
    const wallpaper = WALLPAPERS[0];
    for (const backdrop of [
      { kind: 'photo', source: 'header', dim: 'medium' },
      { kind: 'wallpaper', wallpaper, dim: 'strong' },
    ] as const) {
      expect(bannerFill({ ...design('photo', false), backdrop }, both)).toBe('plain');
      expect(bannerFill({ ...design('header', false), backdrop }, both)).toBe('image');
    }
    expect(
      bannerFill(
        {
          ...design('photo', false),
          backdrop: { kind: 'gradient', from: '#000000', to: '#FFFFFF', direction: 'down' },
        },
        both
      )
    ).toBe('colours');
  });

  it('a photo backdrop whose image is missing draws nothing, so it is no photo behind', () => {
    const backdrop = { kind: 'photo', source: 'header', dim: 'medium' } as const;
    expect(bannerFill({ ...design('photo', false), backdrop }, { photo: both.photo })).toBe(
      'colours'
    );
  });
});

describe('plain band', () => {
  const palette = CARD_PRESETS.links.palette;
  it('takes the accent when it stands apart from the ground at 3:1', () => {
    expect(
      plainBand({
        ...design('photo', true),
        palette: { ...palette, ground: '#FFFFFF', accent: '#1A4FD6' },
      })
    ).toBe('#1A4FD6');
  });

  it('takes the ground when the accent is too close to it', () => {
    expect(
      plainBand({
        ...design('photo', true),
        palette: { ...palette, ground: '#FFFFFF', accent: '#F2F2F2' },
      })
    ).toBe('#FFFFFF');
  });
});

const pixels = (...runs: [number, [number, number, number, number]][]) =>
  new Uint8ClampedArray(runs.flatMap(([count, rgba]) => Array(count).fill(rgba).flat()));

describe('dominant colours', () => {
  it('most common first, transparent pixels skipped', () => {
    expect(
      dominantColours(
        pixels([5, [200, 30, 30, 255]], [9, [20, 40, 200, 255]], [50, [0, 255, 0, 0]])
      )
    ).toEqual(['rgb(20,40,200)', 'rgb(200,30,30)']);
  });

  it('near shades of one colour count once, at most three', () => {
    expect(
      dominantColours(
        pixels(
          [9, [200, 30, 30, 255]],
          [8, [230, 30, 30, 255]],
          [7, [20, 40, 200, 255]],
          [6, [20, 200, 40, 255]],
          [5, [250, 250, 250, 255]]
        )
      )
    ).toEqual(['rgb(200,30,30)', 'rgb(20,40,200)', 'rgb(20,200,40)']);
  });

  it('one colour is a flat band, more a gradient', () => {
    expect(bandGradient([])).toBeUndefined();
    expect(bandGradient(['rgb(1,2,3)'])).toBe('rgb(1,2,3)');
    expect(bandGradient(['rgb(1,2,3)', 'rgb(4,5,6)'])).toBe(
      'linear-gradient(120deg, rgb(1,2,3), rgb(4,5,6))'
    );
  });
});
