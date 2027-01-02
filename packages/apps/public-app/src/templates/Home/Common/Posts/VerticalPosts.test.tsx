import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { MainVerticalPosts } from './VerticalPosts';

let posts: string[] = [];
let hasNextPage = false;

vi.mock('@tanstack/react-virtual', () => import('../../../../testing/windowVirtualizer'));
vi.mock('../../../../components/Dialog/LoginDialog/LoginDialog', () => ({ default: () => null }));
vi.mock('@homebase-id/common-app', () => ({
  t: (text: string) => text,
  BLOG_POST_INFIITE_PAGE_SIZE: 30,
  HOME_ROOT_PATH: '/',
  useDotYouClientContext: () => ({ isOwner: () => false, isAuthenticated: () => false }),
  useChannels: () => ({ data: [] }),
  usePostsInfinite: () => ({ hasNextPage, isFetched: true }),
  flattenInfinteData: () => posts.map((fileId) => ({ fileId })),
  PostTeaser: ({ postFile }: { postFile: { fileId: string } }) => <b>{postFile.fileId}</b>,
  SubtleMessage: ({ children }: { children: ReactNode }) => <i>{children}</i>,
}));

const draw = (limit?: number) => {
  vi.stubGlobal('window', { scrollY: 0, screenY: 0, location: { pathname: '/' } });
  return renderToStaticMarkup(
    <MemoryRouter>
      <MainVerticalPosts className="" limit={limit} />
    </MemoryRouter>
  );
};

it('tells the end of the posts, but not where a limit cut them', () => {
  posts = ['a', 'b', 'c'];
  expect(draw()).toContain('No more posts');
  expect(draw(2)).toMatch(/<b>a<\/b>.*<b>b<\/b>/);
  expect(draw(2)).not.toMatch(/<b>c<\/b>|No more posts|Loading/);
  expect(draw(3)).toContain('No more posts');
  hasNextPage = true;
  expect(draw(3)).not.toMatch(/No more posts|Loading/);
  expect(draw(4)).toContain('Loading...');
});

it('says that there is nothing only when there is nothing more to look through', () => {
  posts = [];
  hasNextPage = true;
  expect(draw()).not.toContain('Nothing has been posted yet');
  hasNextPage = false;
  expect(draw()).toContain('Nothing has been posted yet');
});
