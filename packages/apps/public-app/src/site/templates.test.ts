import { expect, it } from 'vitest';
import FILE from '../../public/homepage-templates/templates.json?raw';
import { readSite } from './siteFormat';

const TEMPLATES: { id: string; name: string; picture: string; site: object }[] = JSON.parse(FILE);
const examples = import.meta.glob('./examples/*.json', { eager: true, import: 'default' });
const pictures = Object.keys(import.meta.glob('../../public/homepage-templates/*.webp'));

it('lists every example as it is now: run `npm run templates` after a change', () => {
  expect(
    Object.fromEntries(TEMPLATES.map(({ id, site }) => [`./examples/${id}.json`, site]))
  ).toEqual(examples);
  expect(new Set(TEMPLATES.map(({ name }) => name)).size).toBe(TEMPLATES.length);
});

it('has a picture for each, and no other', () => {
  expect(
    TEMPLATES.map(({ picture }) => `../../public/homepage-templates/${picture}`).sort()
  ).toEqual(pictures.sort());
});

it.each(TEMPLATES)('$name says nothing the format doesn’t know', ({ site }) => {
  expect(readSite(site)).toMatchObject(site);
});
