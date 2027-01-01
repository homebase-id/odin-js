import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import PAGE from '../../index.html?raw';
import { FONT_STACKS } from '../cards/CardDesign';

// Vitest gives an empty file for an imported one
const css = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const LOOK = css('./pageText.css');
const FONTS = css('../cards/fonts.css');
const THEME = css('../../../../common/common-app/src/theme/homebase-m3.css');

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } }));

it('has the place for the server’s text, before the app and outside a noscript', () => {
  const body = PAGE.slice(PAGE.indexOf('<body'));
  expect(body.indexOf('<!-- @@page-text@@ -->')).toBeGreaterThan(0);
  expect(body.indexOf('<!-- @@page-text@@ -->')).toBeLessThan(body.indexOf('id="root"'));
  expect(PAGE).not.toContain('noscript');
});

it('knows every font of a site', () => {
  for (const [id, stack] of Object.entries(FONT_STACKS)) {
    const family = stack.split(',')[0];
    expect(LOOK).toMatch(
      new RegExp(
        `\\[data-font='${id}'\\],\\s*body > #page-text\\[data-heading-font='${id}'\\][^{]*{\\s*font-family: ${family},`
      )
    );
    expect(FONTS).toContain(`font-family: ${family};`);
  }
});

it('has Homebase’s own dark colours for a site without its own', () => {
  const colorsOf = (selector: string) => {
    const rules = THEME.slice(THEME.indexOf(`${selector} {`)).split('}')[0];
    const value = (name: string): string => {
      const found = new RegExp(`--color-${name}: ([^;]*);`).exec(rules)![1];
      const other = /var\(--color-([^)]*)\)/.exec(found);
      return other ? value(other[1]) : found;
    };
    return [value('page-background'), value('foreground')];
  };
  const own = [...LOOK.matchAll(/var\(--page-text-(?:page-background|foreground), ([\d ]+)\)/g)];
  expect(own.map(([, color]) => color)).toEqual([...colorsOf('.dark'), ...colorsOf('.dark')]);
});

it.each([
  ['', null, undefined],
  ['', '1', '1'],
  ['', '0', '0'],
  ['?prefersDark=0', '1', '0'],
  ['?prefersDark=1', '0', '1'],
])('knows the visitor’s own choice of dark or light: %s %s', (search, stored, expected) => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PAGE)![1];
  const dataset: { prefersDark?: string } = {};
  const window = { location: { pathname: '/about', hostname: 'sam.example', search } };
  new Function('window', 'localStorage', 'document', 'fetch', script)(
    window,
    { getItem: (key: string) => (key === 'prefersDark' ? stored : null) },
    { documentElement: { dataset } },
    () => undefined
  );
  expect(dataset.prefersDark).toBe(expected);
});
