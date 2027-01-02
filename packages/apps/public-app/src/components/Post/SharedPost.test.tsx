import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const location = { hostname: 'sam.example', host: 'sam.example', pathname: '/', search: '' };
  vi.stubGlobal('window', { location, btoa, atob });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
const { DotYouClientProvider, EmbeddedPostContent, LinkCardContext } = await import(
  '@homebase-id/common-app'
);
const { BlogConfig } = await import('@homebase-id/js-lib/public');
const { LinkCard } = await import('./LinkCard');

const TINY = { pixelWidth: 1200, pixelHeight: 600, contentType: 'image/webp', content: 'AAAA' };
const ELSEWHERE = 'a1000000000040008000000000000001';
const LINK = JSON.stringify([{ url: 'https://shop.example', title: 'A shop', hasImage: true }]);

/** What a signed-out visitor of sam.example sees of a post they shared, and whether its media would be asked for */
const draw = (authorOdinId: string, channelId: string, key = 'pst_mdi0', more: object = {}) => {
  const queryClient = new QueryClient();
  const content = {
    ...{ id: 'p', slug: 'p', type: 'Media', caption: 'Seen', channelId, authorOdinId },
    ...{ fileId: 'f', globalTransitId: 'g', permalink: 'https://kim.example/p', userDate: 1 },
    primaryMediaFile: { fileKey: key, type: 'image/jpeg' },
    previewThumbnail: TINY,
    payloads: [{ key, contentType: 'image/jpeg', previewThumbnail: TINY, ...more }],
  };
  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <DotYouClientProvider>
        <MemoryRouter>
          <LinkCardContext value={LinkCard}>
            <EmbeddedPostContent content={content as never} />
          </LinkCardContext>
        </MemoryRouter>
      </DotYouClientProvider>
    </QueryClientProvider>
  );
  const asks =
    html.includes('data-odinid="kim.example"') ||
    queryClient.getQueryCache().findAll({ queryKey: ['image', 'kim.example'] }).length > 0;
  return { html, asks };
};

it('names the media of another identity’s post, which a visitor can’t get', () => {
  const { html, asks } = draw('kim.example', ELSEWHERE);
  expect(html).toContain('See media');
  expect(html).not.toContain('data:image/webp');
  expect(asks).toBe(false);
});

it('shows the tiny picture of one in the channel each identity has', () => {
  const { html, asks } = draw('kim.example', BlogConfig.PublicChannelId);
  expect(html).not.toContain('See media');
  expect(html).toContain('data:image/webp');
  expect(asks).toBe(false);
});

it('shows a link’s card there, without its sharp picture', () => {
  const { html, asks } = draw('kim.example', BlogConfig.PublicChannelId, 'pst_links', {
    descriptorContent: LINK,
  });
  expect(html).toContain('A shop');
  expect(asks).toBe(false);
});

it('shows the picture of a post of this identity itself', () => {
  expect(draw('sam.example', ELSEWHERE).html).toContain('data-filekey="pst_mdi0"');
});
