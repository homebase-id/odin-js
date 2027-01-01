import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ApiType, DotYouClient, PayloadDescriptor } from '@homebase-id/js-lib/core';
import type { LinkPreview } from '@homebase-id/js-lib/media';

vi.hoisted(() => {
  vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' }, btoa, atob });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
const { LinkPreviewItem } = await import('./Link');
const { DotYouClientContext } = await import('../hooks');

const DRIVE = { alias: 'drive', type: 'type' };
const URL = 'https://shop.example/a/long/way/down';
const TINY = { pixelWidth: 1200, pixelHeight: 600, contentType: 'image/webp', content: 'AAAA' };

const draw = (descriptor: object, preview?: object, previewThumbnail?: object) => {
  const queryClient = new QueryClient();
  if (preview)
    queryClient.setQueryData(
      ['link-metadata', 'drive', 'f', 'pst_links'],
      [preview as LinkPreview]
    );
  const payload = {
    key: 'pst_links',
    descriptorContent: JSON.stringify([{ url: URL, ...descriptor }]),
    previewThumbnail,
  } as unknown as PayloadDescriptor;
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <DotYouClientContext.Provider
        value={new DotYouClient({ hostIdentity: 'sam.example', api: ApiType.Guest })}
      >
        <LinkPreviewItem targetDrive={DRIVE} fileId="f" payload={payload} keepPlace />
      </DotYouClientContext.Provider>
    </QueryClientProvider>
  );
};
/** What takes up room: everything but the words, and the pictures, which lie in their place */
const placeOf = (html: string) =>
  html.replace(/<img[^>]*class="absolute inset-0[^>]*>/g, '').replace(/>[^<]+</g, '><');

const SOME = { url: URL, title: 'A shop', imageUrl: 'data:image/png;base64,AAAA' };
it.each([
  ['a picture', { hasImage: true, imageWidth: 1600, imageHeight: 900 }, TINY, 1600 / 900],
  ['a picture of unknown size', { hasImage: true }, TINY, 2],
  ['a picture without a tiny one', { hasImage: true }, undefined, 16 / 9],
  ['no picture', { hasImage: false }, undefined, undefined],
])(
  'a link with %s takes the same place before and after it is there',
  (_, descriptor, tiny, ratio) => {
    const before = draw(descriptor, undefined, tiny);
    expect(before).toMatch(/<p class="[^"]*font-bold[^"]*">[^<]*shop[^<]*<\/p>/);
    expect(before).toContain(`href="${URL}"`);
    expect(/aspect-ratio:([\d.]+)/.exec(before)?.[1]).toBe(ratio?.toString());
    expect(before.includes('data:image/webp')).toBe(!!tiny);

    for (const preview of [
      { ...SOME, description: 'Everything for the garden. '.repeat(40), title: 'Long '.repeat(40) },
      { ...SOME, description: 'Things', imageWidth: 10, imageHeight: 1000 },
      { ...SOME, description: undefined },
      { ...SOME, imageUrl: undefined },
      { url: URL },
    ]) {
      const after = draw(descriptor, preview, tiny);
      if (preview.title) expect(after).toContain(preview.title.slice(0, 6));
      expect(placeOf(after)).toBe(placeOf(before));
    }
  }
);

it('cuts a title off after a line, and a description after two', () => {
  const html = draw({ hasImage: false }, { ...SOME, description: 'Things' });
  expect(html).toMatch(/<p class="[^"]*truncate[^"]*">A shop<\/p>/);
  expect(html).toMatch(/<p class="[^"]*line-clamp-2 h-10 leading-5[^"]*">Things<\/p>/);
});
