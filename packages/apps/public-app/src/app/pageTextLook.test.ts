import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import PAGE from '../../index.html?raw';
import { FONT_STACKS } from '../cards/CardDesign';
import { SCROLL_STORAGE_KEY } from './PageText';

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

/** Runs the page's own script, which is there before the app */
const load = ({ search = '', prefersDark = null as string | null, type = 'navigate' }) => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PAGE)![1];
  const dataset: Record<string, string> = {};
  const listeners: Record<string, () => void> = {};
  const kept: Record<string, string> = {
    [SCROLL_STORAGE_KEY]: JSON.stringify({ '/about': 900, '/links': 5 }),
  };
  const globals = {
    window: {
      location: { pathname: '/about', hostname: 'sam.example', search },
      addEventListener: (on: string, listener: () => void) => (listeners[on] = listener),
    },
    localStorage: { getItem: (key: string) => (key === 'prefersDark' ? prefersDark : null) },
    sessionStorage: {
      getItem: (key: string) => kept[key],
      setItem: (key: string, value: string) => (kept[key] = value),
    },
    document: { documentElement: { dataset } },
    performance: { getEntriesByType: () => [{ type }] },
    fetch: () => undefined,
  };
  new Function(...Object.keys(globals), script)(...Object.values(globals));
  return { dataset, listeners, places: JSON.parse(kept[SCROLL_STORAGE_KEY]) };
};

it.each([
  ['', null, undefined],
  ['', '1', '1'],
  ['', '0', '0'],
  ['?prefersDark=0', '1', '0'],
  ['?prefersDark=1', '0', '1'],
])('knows the visitor’s own choice of dark or light: %s %s', (search, prefersDark, expected) => {
  expect(load({ search, prefersDark }).dataset.prefersDark).toBe(expected);
});

it('knows whether the visitor has moved, and forgets the place of an earlier visit', () => {
  const { dataset, listeners, places } = load({});
  expect(dataset).not.toHaveProperty('moved');
  listeners.wheel();
  expect(dataset).toHaveProperty('moved');

  expect(places).toEqual({ '/links': 5 });
  for (const type of ['reload', 'back_forward'])
    expect(load({ type }).places).toEqual({ '/about': 900, '/links': 5 });
});
