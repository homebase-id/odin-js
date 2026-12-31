import { expect, it } from 'vitest';
import { MAX_DOCUMENT_BYTES, MAX_PAGE_FILES, problemsOfPage } from '@homebase-id/js-lib/public';
import FREE_PAGE from './FREE-PAGE.md?raw';

it('FREE-PAGE.md has the limits, and an example that can be saved', async () => {
  expect(FREE_PAGE).toContain(`| The document, with its css | ${MAX_DOCUMENT_BYTES / 1024} KB |`);
  expect(FREE_PAGE).toContain(`| Files | ${MAX_PAGE_FILES} |`);
  const document = FREE_PAGE.match(/```html\n([\s\S]*?)```/)?.[1] ?? '';
  const files = ['fonts/hand.woff2', 'images/paper.png', 'images/oven.jpg'].map((name) => ({
    name,
    content: new Blob(['x']),
  }));
  expect(await problemsOfPage({ document, files })).toEqual([]);
});
