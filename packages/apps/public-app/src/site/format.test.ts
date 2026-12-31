import { describe, expect, it } from 'vitest';
import FORMAT from './FORMAT.md?raw';
import {
  type Block,
  LISTS,
  MAX_DEPTH,
  MAX_LIMIT,
  NAMES,
  PICTURES,
  readSite,
  RESERVED,
} from './siteFormat';

const quoted = (value: string) => `"${value}"`;
const sections = FORMAT.split(/^#+ /m);
const rowsOf = (setting: string, text = FORMAT) =>
  text.split('\n').filter((line) => line.startsWith(`| \`${setting}\` |`));

// Every setting of every block, so that one added in the code can't be left out here, or there
const BLOCKS: {
  [K in Block['kind']]: Required<Omit<Extract<Block, { kind: K }>, 'share'>> & Pick<Block, 'share'>;
} = {
  ...(['box', 'row', 'grid'] as const).reduce(
    (all, kind) => ({
      ...all,
      [kind]: {
        kind,
        background: { color: 'soft', pattern: 'dots' },
        width: 'text',
        height: 'small',
        place: 'top',
        space: 'none',
        align: 'end',
        corners: 'square',
        border: true,
        shadow: 'hard',
        overlap: 'half',
        reverse: true,
        columns: 2,
        blocks: [],
      },
    }),
    {} as Pick<typeof BLOCKS, 'box' | 'row' | 'grid'>
  ),
  heading: { kind: 'heading', text: 'x', level: 'small', size: 'giant' },
  text: { kind: 'text', markdown: 'x', from: 'about', size: 'small', quiet: true },
  picture: {
    kind: 'picture',
    picture: 'noir',
    description: 'x',
    shape: 'tall',
    corners: 'slight',
  },
  button: { kind: 'button', label: 'x', link: '/', outlined: true },
  icon: { kind: 'icon', name: 'sun' },
  line: { kind: 'line' },
  details: { kind: 'details', title: 'x', blocks: [] },
  menu: { kind: 'menu', look: 'text' },
  name: { kind: 'name', level: 'small', size: 'huge' },
  photo: { kind: 'photo', size: 'full', shape: 'rounded', overlap: 'half' },
  banner: { kind: 'banner' },
  status: { kind: 'status' },
  follow: { kind: 'follow' },
  bio: { kind: 'bio', include: ['full'] },
  ...(Object.keys(LISTS) as (keyof typeof LISTS)[]).reduce(
    (all, kind) => ({
      ...all,
      [kind]: {
        kind,
        look: Object.keys(LISTS[kind].looks)[0],
        columns: 2,
        limit: 2,
        space: 'huge',
        include: ['own'],
        title: 'x',
        outlined: true,
      },
    }),
    {} as Pick<typeof BLOCKS, keyof typeof LISTS>
  ),
};

describe('FORMAT.md says everything the code reads', () => {
  it.each(Object.entries(NAMES))('the names of %s', (path, names) => {
    const setting = path.split('.').pop() as string;
    const row = [...rowsOf(path), ...rowsOf(setting)].find((line) =>
      names.every((name) => line.includes(quoted(name)))
    );
    expect(row, `no row of ${path} with ${names.join(', ')}`).toBeDefined();
  });

  it('the pictures', () => {
    PICTURES.forEach((name) => expect(rowsOf('picture')[0]).toContain(quoted(name)));
  });

  it('the addresses that are Homebase’s own', () => {
    const about = FORMAT.slice(FORMAT.indexOf('These addresses belong to Homebase'));
    const named = about.slice(0, about.indexOf('.')).match(/`[^`]+`/g);
    expect(named).toEqual(RESERVED.map((address) => `\`${address}\``));
  });

  const cells = (row: string) =>
    row
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
  it.each(Object.entries(LISTS))('the looks and defaults of %s', (kind, { looks, names }) => {
    const rows = rowsOf(kind).map(cells);
    expect(rows.slice(0, Object.keys(looks).length).map(([, look]) => look)).toEqual(
      Object.keys(looks).map((look) => `\`"${look}"\``)
    );
    Object.values(looks).forEach(({ columns, limit, space }, index) => {
      const [, , , ownColumns, ownLimit, ownSpace] = rows[index];
      expect(ownColumns).toBe(
        columns === undefined ? '' : columns ? `${columns}` : 'as many as fit'
      );
      expect(ownLimit).toMatch(limit ? new RegExp(`^${limit}$`) : /^(all|the newest)/);
      expect(ownSpace).toBe(space ? `\`"${space}"\`` : '');
    });
    names?.forEach((name) => expect(rowsOf(kind).at(-1)).toContain(quoted(name)));
  });

  it.each(Object.values(BLOCKS))('the block $kind and its settings', (block) => {
    const { kind, ...settings } = block;
    const isBox = 'height' in settings;
    const about = isBox
      ? sections.find((section) => section.startsWith('Containers'))
      : kind in LISTS
        ? sections.find((section) => section.startsWith('Lists'))
        : sections.find((section) => section.split('\n')[0].includes(`\`${kind}\``));
    expect(about, `no section about ${kind}`).toContain(`\`${kind}\``);
    Object.keys(settings).forEach((setting) => expect(about).toContain(`\`${setting}\``));
  });

  it('the numbers', () => {
    expect(FORMAT).toContain(`at most ${MAX_DEPTH} containers deep`);
    expect(rowsOf('limit')[0]).toContain(`\`1\` to \`${MAX_LIMIT}\``);
    expect(
      readSite({ pages: [{ address: 'a', blocks: [{ kind: 'posts', limit: 30 }] }] })
    ).toMatchObject({ pages: [{ blocks: [{ limit: 30 }] }] });
    expect(MAX_LIMIT).toBe(30);
  });

  it('with an example that is valid as it is written', () => {
    const json = JSON.parse(FORMAT.match(/```json\n([\s\S]*?)```/)?.[1] ?? '');
    expect(json.pages).toHaveLength(2);
    expect(readSite(json)).toMatchObject(json);
  });
});
