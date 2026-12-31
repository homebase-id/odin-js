import { expect, it } from 'vitest';
import FILE from '../../public/homepage-templates/templates.json?raw';
import { readSite } from './siteFormat';

const TEMPLATES: { id: string; name: string; picture: string; site: object }[] = JSON.parse(FILE);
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
