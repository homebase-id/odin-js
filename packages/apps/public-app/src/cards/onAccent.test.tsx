import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { applyOverrides } from './overrides';
import { CARD_PRESETS } from './presets';
import { CardPage } from './CardPage';
import { HomebaseCard } from './HomebaseCard';
import { toCardData } from './toCardData';
import { cardVars, type LayoutId } from './CardDesign';
import { contrastOf } from './colour';

vi.mock('@homebase-id/common-app', () => ({
  HOME_ROOT_PATH: '/home/',
  t: (text: string) => text,
  toSocialLink: () => ({ type: 'x', link: '', children: '', icon: () => null }),
  useDotYouClientContext: () => ({
    isOwner: () => false,
    isAuthenticated: () => false,
    getLoggedInIdentity: () => 'visitor.dotyou.cloud',
  }),
}));
vi.mock('./parts/SignIn', () => ({
  CardSignIn: ({ className }: { className?: string }) => (
    <button type="button" className={className}>
      Sign in
    </button>
  ),
}));

const data = toCardData(
  {
    odinId: 'frodo.dotyou.cloud',
    firstName: 'Frodo',
    links: [{ id: 'l1', text: 'Shire Weekly', target: 'https://shire.example/w' }],
    socials: [],
    posts: [],
  },
  () => undefined
);

// A dull accent: neither the ground nor the ink reaches AA on it, so only black or white does
const DULL = { palette: { accent: '#7A7A7A' } };

const onAccentClasses = (html: string) =>
  [...html.matchAll(/class="([^"]*bg-\[(?:color:)?var\(--card-accent\)\][^"]*)"/g)].map((m) => m[1]);

describe.each(['links', 'dossier'] as LayoutId[])('%s: text drawn on the accent', (layout) => {
  const design = applyOverrides(CARD_PRESETS[layout], DULL);
  const renders = [
    renderToStaticMarkup(
      <MemoryRouter>
        <CardPage design={design} data={data} />
      </MemoryRouter>
    ),
    renderToStaticMarkup(
      <MemoryRouter>
        <HomebaseCard design={design} data={data} />
      </MemoryRouter>
    ),
  ];

  it('uses --card-on-accent on every accent fill', () => {
    const fills = renders.flatMap(onAccentClasses);
    expect(fills.length).toBeGreaterThan(0);
    for (const cls of fills) expect(cls).toContain('text-[color:var(--card-on-accent)]');
  });

  it('--card-on-accent reaches 4.5:1 on a dull accent', () => {
    const vars = cardVars(design) as Record<string, string>;
    expect(contrastOf(vars['--card-on-accent'], design.palette.accent)).toBeGreaterThanOrEqual(4.5);
  });
});
