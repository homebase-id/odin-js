import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import PAGE from '../../index.html?raw';
import { FONT_STACKS } from '../cards/CardDesign';

// Vitest gives an empty file for an imported one
const css = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const FONTS = css('../cards/fonts.css');
const THEME = css('../../../../common/common-app/src/theme/homebase-m3.css');

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } }));

it('has the place for the server’s text, before the app and outside a noscript', () => {
  const body = PAGE.slice(PAGE.indexOf('<body'));
  expect(body.indexOf('<!-- @@page-text@@ -->')).toBeGreaterThan(0);
  expect(body.indexOf('<!-- @@page-text@@ -->')).toBeLessThan(body.indexOf('id="root"'));
  expect(PAGE).not.toContain('noscript');
});

it('knows every font of a site, and loads the files the app does', () => {
  for (const [id, stack] of Object.entries(FONT_STACKS)) {
    const family = stack.split(',')[0];
    for (const attribute of ['data-font', 'data-heading-font'])
      expect(PAGE).toMatch(
        new RegExp(`\\[${attribute}='${id}'\\] {\\s*--(heading-)?font: ${family}`)
      );
    expect(PAGE).toContain(`font-family: ${family};`);
  }
  const files = [...PAGE.matchAll(/\/fonts\/[^']*/g)].map(([file]) => file);
  expect(files.filter((file) => !FONTS.includes(file))).toEqual([]);
});

it('has Homebase’s own colours for a site without its own', () => {
  const colorsOf = (selector: string) => {
    const rules = THEME.slice(THEME.indexOf(`${selector} {`)).split('}')[0];
    const value = (name: string): string => {
      const found = new RegExp(`--color-${name}: ([^;]*);`).exec(rules)![1];
      const other = /var\(--color-([^)]*)\)/.exec(found);
      return other ? value(other[1]) : found;
    };
    return [value('page-background'), value('foreground')];
  };
  const own = [...PAGE.matchAll(/var\(--page-text-(?:page-background|foreground), ([\d ]+)\)/g)];
  expect(own.map(([, color]) => color)).toEqual([...colorsOf(':root'), ...colorsOf('.dark')]);
});
