import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const location = { hostname: 'sam.example', host: 'sam.example', pathname: '/', search: '' };
  vi.stubGlobal('window', { location, btoa, atob });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
const { DotYouClientProvider, LinkCardContext, PrimaryMedia } = await import(
  '@homebase-id/common-app'
);
const { LinkCard } = await import('./LinkCard');

const ID = 'a1000000-0000-4000-8000-000000000001';
const ADDRESS = 'https://shop.example/a/long/way/down';
const TINY = { pixelWidth: 1200, pixelHeight: 600, contentType: 'image/webp', content: 'AAAA' };
const MESSAGE = 'This old link needs to be updated.';

/** In a post, on the public website: what is drawn, and what a browser would ask for */
const draw = (
  contentType: string,
  descriptor: object,
  previewThumbnail?: object,
  card = LinkCard
) => {
  const queryClient = new QueryClient();
  const file = {
    key: 'pst_links',
    contentType,
    descriptorContent: JSON.stringify([{ url: ADDRESS, ...descriptor }]),
    previewThumbnail,
  };
  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <DotYouClientProvider>
        <LinkCardContext value={card}>
          <PrimaryMedia file={file as never} fileId="f" channelId={ID} lastModified={1} />
        </LinkCardContext>
      </DotYouClientProvider>
    </QueryClientProvider>
  );
  const asked = queryClient
    .getQueryCache()
    .getAll()
    .filter(({ options }) => (options as { enabled?: boolean }).enabled !== false)
    .map(({ queryKey }) => queryKey[0]);
  return { html, asked };
};
const wordsIn = (html: string) =>
  [...html.matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map(([, text]) =>
    text.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  );

// As chat-kmp LinkPreviewPayloadBuilder writes it: the text in the descriptor, and the plain picture
const APP = {
  hasImage: true,
  imageWidth: 1600,
  imageHeight: 900,
  title: 'A shop',
  description: 'Things',
};

it('is complete from the post’s file when the app wrote it, and fetches only its picture', () => {
  const { html, asked } = draw('image/jpeg', APP, TINY);
  expect(wordsIn(html)).toEqual(['shop', 'A shop', 'Things']);
  expect(html).toContain('aspect-ratio:1600/900');
  expect(html).toContain('data:image/webp;base64,AAAA');
  expect(asked).toEqual(['image']);
});

it('draws long texts, quotes and emoji, and cuts them off', () => {
  const title = `"Shoes" & <b>boots</b> 👢 ${'on and on '.repeat(20)}`;
  const { html } = draw('image/jpeg', { ...APP, title, description: title }, TINY);
  const [, shownTitle, shownDescription] = wordsIn(html);
  expect(html).not.toContain('<b>');
  expect(shownTitle).toMatch(/^"Shoes" & &lt;b&gt;boots&lt;\/b&gt; 👢 on and on .*\.\.\.$/);
  expect(shownDescription.length).toBeGreaterThan(shownTitle.length);
});

// The app leaves the text out for a page without any, and when it doesn't fit
it('shows the address of a link the app wrote without a title, and not that it is old', () => {
  const { html, asked } = draw('application/octet-stream', {
    hasImage: false,
    title: '',
    description: '',
  });
  expect(wordsIn(html)).toEqual(['shop', ADDRESS, '']);
  expect(html).not.toContain('<img');
  expect(asked).toEqual([]);
});

it.each([
  ['with its tiny picture', { hasImage: true, imageWidth: 800, imageHeight: 400 }, TINY],
  ['without one', { hasImage: true }, undefined],
  ['without a picture', { hasImage: false }, undefined],
])('says of one the web wrote that it is old, %s, and fetches nothing', (_, descriptor, tiny) => {
  const { html, asked } = draw('application/json', descriptor, tiny);
  expect(wordsIn(html)).toEqual(['shop', MESSAGE, ADDRESS]);
  expect(html).toContain(`href="${ADDRESS}"`);
  expect(html.includes('<img')).toBe(!!tiny);
  expect(asked).toEqual([]);
});

it('is the public website’s alone: elsewhere the payload is read as before', async () => {
  const { LinkPreviewItem } = await import('@homebase-id/common-app');
  const { html, asked } = draw('application/json', { hasImage: false }, undefined, LinkPreviewItem);
  expect(html).not.toContain(MESSAGE);
  expect(asked).toEqual(['link-metadata']);
});

it('names the link its picture is, also when that is only the tiny one', () => {
  expect(draw('image/jpeg', APP, TINY).html).toMatch(/<a [^>]*aria-label="A shop"/);
  expect(draw('application/json', { hasImage: true }, TINY).html).toMatch(
    /<a [^>]*aria-label="https:\/\/shop.example\/a\/long\/way\/down"/
  );
});
