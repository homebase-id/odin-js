import { expect, it } from 'vitest';
import {
  HomePageConfig,
  LEFT_OUT,
  MAX_DOCUMENT_BYTES,
  MAX_NAME_LENGTH,
  MAX_PAGE_FILES,
  PAGE_FILE_TYPES,
  problemsOfPage,
} from '@homebase-id/js-lib/public';
import FREE_PAGE from './FREE-PAGE.md?raw';
import STORED from './SITES-STORED.md?raw';

it('FREE-PAGE.md has the limits, and an example that can be saved', async () => {
  expect(FREE_PAGE).toContain(`| The document, with its css | ${MAX_DOCUMENT_BYTES / 1024} KB |`);
  expect(FREE_PAGE).toContain(`| Files | ${MAX_PAGE_FILES} |`);
  expect(FREE_PAGE).toContain(`with its folders | ${MAX_NAME_LENGTH} characters |`);
  const document = FREE_PAGE.match(/```html\n([\s\S]*?)```/)?.[1] ?? '';
  const files = ['fonts/hand.woff2', 'images/paper.png', 'images/oven.jpg'].map((name) => ({
    name,
    content: new Blob(['x'], { type: PAGE_FILE_TYPES[name.split('.')[1]] }),
  }));
  expect(await problemsOfPage({ document, files })).toEqual([]);
});

it('FREE-PAGE.md names what is left out, and the types of file', () => {
  const namedAfter = (words: string) =>
    FREE_PAGE.split(words)[1]
      ?.split('\n\n')[0]
      .match(/`[^`]+`/g)
      ?.map((name) => name.slice(1, -1));
  expect(namedAfter('left out with what is in them:')).toEqual(LEFT_OUT.withContent);
  expect(namedAfter('what is in it stays:')).toEqual(LEFT_OUT.tagsOnly);
  for (const type of Object.keys(PAGE_FILE_TYPES).filter((each) => each !== 'jpeg'))
    expect(FREE_PAGE).toContain(`\`${type}\``);
});

it('SITES-STORED.md has the numbers and names the code uses', () => {
  for (const word of [
    HomePageConfig.SiteFileType,
    HomePageConfig.PublicPageFileType,
    HomePageConfig.SiteAssetFileType,
    HomePageConfig.PublicAssetFileType,
    'page_htm',
    'page_files',
    'dflt_key',
    'text/plain',
    'application/json',
    ...Object.values(PAGE_FILE_TYPES),
  ])
    expect(STORED).toContain(`\`${word}\``);
  expect(STORED).toContain(`more than ${MAX_PAGE_FILES} files`);
  expect(STORED).toContain(`more than ${MAX_NAME_LENGTH} characters`);
  expect(STORED).toContain(`over ${MAX_DOCUMENT_BYTES / 1024} KB`);
});
