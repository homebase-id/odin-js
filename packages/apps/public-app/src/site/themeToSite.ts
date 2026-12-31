import { HomePageTheme } from '@homebase-id/js-lib/public';

type Json = Record<string, unknown>;

const DEFAULT_TABS = ['Posts', 'Links', 'About', 'Connections'];

const POSTS_LIST: Json = {
  kind: 'row',
  space: 'medium',
  reverse: true,
  blocks: [
    { kind: 'channels', look: 'list', share: 'narrow' },
    { kind: 'posts', look: 'list', share: 'wide' },
  ],
};
const ALL_LINKS: Json = {
  kind: 'links',
  look: 'buttons',
  columns: 1,
  include: ['own', 'social'],
};
const ABOUT: Json[] = [{ kind: 'bio' }, { kind: 'experience', look: 'cards' }];
const CONNECTIONS: Json = { kind: 'connections', look: 'cards', columns: 3 };

const header = (withLinks: boolean): Json[] => [
  { kind: 'box', width: 'full', height: 'small', background: { picture: 'banner' } },
  {
    kind: 'row',
    width: 'page',
    align: 'center',
    blocks: [
      { kind: 'photo', size: 'large', shape: 'circle', overlap: 'half' },
      {
        kind: 'box',
        space: 'none',
        blocks: [{ kind: 'name', level: 'title' }, { kind: 'status' }],
      },
      {
        kind: 'box',
        align: 'end',
        share: 'fit',
        space: 'small',
        blocks: [
          { kind: 'social', look: 'icons' },
          {
            kind: 'row',
            space: 'small',
            blocks: [
              { kind: 'follow' },
              ...(withLinks ? [{ kind: 'links', look: 'buttons', include: ['own'] }] : []),
            ],
          },
        ],
      },
    ],
  },
];

const cover = (settings: Json): Json => ({
  kind: 'row',
  width: 'page',
  height: 'screen',
  space: 'large',
  blocks: [
    { kind: 'photo', size: 'full', shape: 'square' },
    {
      kind: 'box',
      blocks: [
        { kind: 'name', level: 'title' },
        ...(settings.tagLine ? [{ kind: 'heading', level: 'small', text: settings.tagLine }] : []),
        // Stored as formatted text, not Markdown, so it stays where it is
        ...(settings.leadText ? [{ kind: 'text', from: 'about' }] : []),
        { kind: 'follow' },
        { kind: 'channels', look: 'cards', columns: 1 },
        { kind: 'links', look: 'buttons', outlined: true, include: ['own'] },
      ],
    },
  ],
});

/** Today's theme settings as a site in JSON, the cover for any theme that isn't one of the other three, as on `/` */
export const themeToSite = (settings: unknown, nameOf = (tab: string) => tab): Json => {
  const theme = (typeof settings === 'object' && settings ? settings : {}) as Json;
  const site = (rest: Json) => ({ version: 1, style: { colors: 'site' }, ...rest });
  const onePage = (top: Json[], blocks: Json[]) =>
    site({ top, home: 'home', pages: [{ address: 'home', title: 'Home', blocks }] });

  const themeId = parseInt(theme.themeId + '');
  if (themeId === HomePageTheme.Links) return onePage(header(true), [ALL_LINKS]);
  const horizontal = themeId === HomePageTheme.HorizontalPosts;
  if (!horizontal && themeId !== HomePageTheme.VerticalPosts) return onePage([], [cover(theme)]);

  const top = header(horizontal);
  if (theme.tabs !== undefined && theme.tabs != 'true')
    return onePage(top, [
      ...ABOUT,
      ALL_LINKS,
      { kind: 'channels', look: 'cards', columns: 3 },
      CONNECTIONS,
    ]);

  const pageOf: Record<string, Json[]> = {
    posts: [horizontal ? { kind: 'posts', look: 'rows' } : POSTS_LIST],
    links: [ALL_LINKS],
    about: ABOUT,
    connections: [CONNECTIONS],
  };
  const tabs = (Array.isArray(theme.tabsOrder) ? theme.tabsOrder : DEFAULT_TABS).filter(
    (tab): tab is string => typeof tab === 'string' && Object.hasOwn(pageOf, tab.toLowerCase())
  );
  return site({
    top: [...top, { kind: 'menu', look: 'pills' }],
    home: 'posts',
    pages: tabs.map((tab) => ({
      address: tab.toLowerCase(),
      title: nameOf(tab),
      blocks: pageOf[tab.toLowerCase()],
    })),
  });
};
