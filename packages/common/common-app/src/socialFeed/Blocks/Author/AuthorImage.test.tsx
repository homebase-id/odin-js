import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { AuthorImage } from './AuthorImage';

let isOwner = false;
let profileImageFileId: string | undefined;
vi.hoisted(() => vi.stubGlobal('window', { btoa, location: { hostname: 'sam.example' } }));
// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('../../../media/Image', () => ({
  Image: ({ alt }: { alt?: string }) => <img alt={alt} />,
}));
vi.mock('../../../identity', () => ({ ContactImage: () => <img alt="" /> }));
vi.mock('../../../hooks', () => ({
  useIsConnected: () => ({}),
  useDotYouClientContext: () => ({ isOwner: () => isOwner }),
}));
vi.mock('../../../hooks/siteData/useSiteData', () => ({
  useSiteData: () => ({ data: { owner: { displayName: 'Sam Rivers', profileImageFileId } } }),
}));

test('the owner’s photo has the owner’s name, and is "You" to the owner', () => {
  for (profileImageFileId of ['photo', undefined]) {
    isOwner = false;
    expect(renderToStaticMarkup(<AuthorImage />)).toContain('alt="Sam Rivers"');
    isOwner = true;
    expect(renderToStaticMarkup(<AuthorImage />)).toContain('alt="You"');
  }
});

test('a link that is only a photo says whose it is', () => {
  expect(renderToStaticMarkup(<AuthorImage odinId="frodo.example" />)).toMatch(
    /^<a href="https:\/\/frodo.example" aria-label="frodo.example">/
  );
});
