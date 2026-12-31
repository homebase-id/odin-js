import dns from 'node:dns';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DotYouClientProvider } from '@homebase-id/common-app';
import { expect, it, vi } from 'vitest';
import { SiteView } from './SiteView';
import { readSite } from './siteFormat';

vi.hoisted(() => {
  vi.stubGlobal('window', {
    location: {
      origin: 'https://frodo.dotyou.cloud',
      hostname: 'frodo.dotyou.cloud',
      pathname: '/',
      search: '',
    },
  });
  vi.stubGlobal('document', { createElement: () => ({}) });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));

const picture = 'https://evil.example/pixel.png';
const HOSTILE = [
  '@evil.example',
  'Hello @evil.example, and @evil.example/x',
  '**x** @evil.example',
  '> @evil.example\n\n- @evil.example',
  `![x](${picture}) **x** ![x](${picture})`,
  `<img src="${picture}"> **x** <img src="${picture}"><script src="${picture}"></script>`,
  `[x](${picture}) ${picture}`,
];

it('a hostile page makes no visitor ask another host for anything', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nodes = [
    { type: 'mention', value: 'evil.example' },
    { type: 'local_image', fileKey: 'x', src: picture },
    { type: 'link', linkText: 'x', linkTarget: picture },
  ];
  const site = readSite({
    pages: [
      {
        address: 'home',
        blocks: [
          ...HOSTILE.map((markdown) => ({ kind: 'text', markdown })),
          { kind: 'text', richText: nodes },
          { kind: 'text', markdown: nodes },
          { kind: 'heading', text: '@evil.example' },
          { kind: 'picture', picture },
          { kind: 'box', background: { picture }, blocks: [{ kind: 'line' }] },
          { kind: 'posts', include: ['evil.example', picture] },
          { kind: 'connections' },
        ],
      },
    ],
  });
  // Real components, and the network cut where every request starts
  const asked = new Set<string>();
  vi.spyOn(dns, 'lookup').mockImplementation(((host: string, ...rest: unknown[]) => {
    asked.add(host);
    (rest.at(-1) as (e: Error) => void)(new Error('no network'));
  }) as unknown as typeof dns.lookup);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <DotYouClientProvider>
        <MemoryRouter>
          <SiteView site={site} hrefOf={(address) => `/${address}`} />
        </MemoryRouter>
      </DotYouClientProvider>
    </QueryClientProvider>
  );
  // On the server a query is only noted down; in a browser each of them runs
  await Promise.allSettled(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.fetch())
  );
  asked.delete('frodo.dotyou.cloud');
  expect([...asked]).toEqual([]);
  expect(html).toContain('href="https://evil.example"');
  // Words may name it, nothing may load it
  expect(html).not.toMatch(/<(img|script|iframe|video|audio|object|embed|link)\b/i);
  expect(html).not.toMatch(/(src|srcset|poster|data)="|url\(/i);
}, 30000);
