import { prerenderToNodeStream } from 'react-dom/static';
import { createBrowserRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

// The app with a router as in a browser: `OwnPageOr` tells a link to `/` from a load of `/` by what react-router keeps
// in the browser's history, so this fails when a new version keeps something else
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('../../hooks/auth/useVerifyToken', () => ({ useVerifyToken: () => ({}) }));
vi.mock('@homebase-id/common-app', () => ({
  HOME_ROOT_PATH: '/',
  useSiteData: () => ({
    data: { home: { templateSettings: { site: { kind: 'page', fileId: 'x' } } } },
    isFetched: true,
    dataUpdatedAt: Infinity,
  }),
  useDotYouClientContext: () => ({ isAuthenticated: () => false, isOwner: () => false }),
  YouAuthLoginBox: () => null,
  HOME_SHARED_SECRET: '',
}));

/** A browser's window, as far as the router looks at it; the history stays when the document is loaded again */
const browserAt = (path: string, state: unknown = null) => {
  const location = new URL(`https://frodo.dotyou.cloud${path}`);
  const history = {
    state,
    pushState: (next: unknown, _: string, to: string) => {
      history.state = next;
      location.href = new URL(to, location).href;
    },
    replaceState: (next: unknown) => (history.state = next),
  };
  const document = { createElement: () => ({}), defaultView: undefined as unknown };
  const window = {
    location,
    history,
    document,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  document.defaultView = window;
  return window;
};

/** Loads the app there, and gives what is on the screen */
const load = async (window: ReturnType<typeof browserAt>) => {
  vi.resetModules();
  vi.stubGlobal('window', window);
  const { OwnPageOr } = await import('./OwnPageOr');
  const router = createBrowserRouter(
    [
      {
        element: <Outlet />,
        children: [
          {
            element: <OwnPageOr />,
            children: [{ index: true, element: <p>today’s homepage</p> }],
          },
          { path: 'posts', element: <Link to="/">home</Link> },
        ],
      },
    ],
    { window: window as unknown as Window }
  );
  const screen = async () => {
    const { prelude } = await prerenderToNodeStream(<RouterProvider router={router} />);
    let html = '';
    for await (const chunk of prelude) html += chunk;
    return html.replace(/<!--.*?-->/g, '');
  };
  return { router, screen };
};

beforeEach(() => vi.stubGlobal('document', undefined));

it('shows today’s homepage when the document is loaded at /, also again', async () => {
  const window = browserAt('/');
  expect(await (await load(window)).screen()).toBe('<p>today’s homepage</p>');
  expect(await (await load(window)).screen()).toBe('<p>today’s homepage</p>');
});

it('shows nothing after a link to /, until the server’s page is there', async () => {
  const window = browserAt('/posts');
  const { router, screen } = await load(window);
  expect(await screen()).toContain('home</a>');
  await router.navigate('/');
  expect(window.location.pathname).toBe('/');
  expect(await screen()).toBe('');

  // The same place loaded again, with the history as the router left it: no second load
  expect(await (await load(window)).screen()).toBe('<p>today’s homepage</p>');
});
