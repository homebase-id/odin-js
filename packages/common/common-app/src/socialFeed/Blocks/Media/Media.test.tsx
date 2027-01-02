import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PostMedia } from './Media';

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example' } }));
// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('../../../media/Image', () => ({
  Image: ({ alt }: { alt?: string }) => <img alt={alt ?? ''} />,
}));
vi.mock('../../../hooks', () => ({
  useDotYouClientContext: () => undefined,
  useIntersection: () => undefined,
  useFile: () => ({}),
}));
vi.mock('@homebase-id/ui-lib', () => ({ useImageCache: () => ({ getFromCache: () => 'kept' }) }));

const draw = (count: number) =>
  renderToStaticMarkup(
    <PostMedia
      postInfo={
        {
          fileId: 'post',
          content: { caption: 'The river', channelId: 'c', primaryMediaFile: { fileKey: 'p0' } },
          payloads: Array.from({ length: count }, (_, index) => ({
            key: `p${index}`,
            contentType: 'image/webp',
          })),
        } as never
      }
    />
  ).match(/ alt="[^"]*"/g);

test('a post’s picture is described by its caption, and of several only the first', () => {
  expect(draw(1)).toEqual([' alt="The river"']);
  expect(draw(3)).toEqual([' alt="The river"', ' alt=""', ' alt=""']);
});
