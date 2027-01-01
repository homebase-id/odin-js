import { expect, it } from 'vitest';
import FILE from '../../public/homepage-templates/templates.json?raw';
import { readSite } from './siteFormat';

type Template = {
  id: string;
  name: string;
  picture: string;
  example?: true;
  coverPhoto?: true;
  site: object;
};
const TEMPLATES: Template[] = JSON.parse(FILE);
const pictures = Object.keys(import.meta.glob('../../public/homepage-templates/*.webp'));

it('has an id, a name and a picture for each, and no picture more', () => {
  for (const names of [TEMPLATES.map(({ id }) => id), TEMPLATES.map(({ name }) => name)]) {
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(TEMPLATES.length);
  }
  expect(
    TEMPLATES.map(({ picture }) => `../../public/homepage-templates/${picture}`).sort()
  ).toEqual(pictures.sort());
});

it.each(TEMPLATES)('$name is valid as it is written', ({ site: json }) => {
  const site = readSite(json);
  // Nothing was corrected: reading is a fixed point, and every setting written is still there
  expect(readSite(site)).toEqual(site);
  expect(site).toMatchObject(json);
});

// Nobody gets made-up text on their own homepage: the Homepage app offers the others only
it('marks those that come with text of their own', () => {
  const texts = (json: unknown): unknown[] =>
    json && typeof json === 'object'
      ? Object.entries(json).flatMap(([key, value]) =>
          ['text', 'markdown'].includes(key) ? [value] : texts(value)
        )
      : [];
  const own = TEMPLATES.filter(({ site }) => texts(site).join(' ').length > 40);
  expect(TEMPLATES.filter(({ example }) => example)).toEqual(own);
  expect(own.map(({ id }) => id)).toEqual(['photographer', 'business', 'invitation']);
});

// The Homepage app offers the cover photo only where it can be seen
it('marks those that show the cover photo', () => {
  const shown = TEMPLATES.filter(({ site }) => JSON.stringify(readSite(site)).includes('"banner"'));
  expect(TEMPLATES.filter(({ coverPhoto }) => coverPhoto)).toEqual(shown);
  expect(shown.map(({ id }) => id)).toEqual(['posts', 'channels', 'business']);
});
