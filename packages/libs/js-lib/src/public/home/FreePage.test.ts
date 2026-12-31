import { describe, expect, it } from 'vitest';
import {
  addressesIn,
  findPageFile,
  mapCssAddresses,
  MAX_DOCUMENT_BYTES,
  problemsOfPage,
  readSrcset,
  readTags,
} from './FreePage';

const file = (name: string) => ({ name, content: new Blob(['x']) });
const page = (document: string, ...names: string[]) => ({ document, files: names.map(file) });

describe('addressesIn', () => {
  it.each([
    ['a picture', '<img alt="a > b" src="images/a.jpg">', ['images/a.jpg']],
    ['no quotes', '<IMG SRC=a.jpg alt=x>', ['a.jpg']],
    ['an entity', '<img src="a&amp;b.jpg">', ['a&b.jpg']],
    [
      'sizes',
      '<img srcset="a.jpg 1x, b.jpg 2x"><source srcset="c.jpg">',
      ['a.jpg', 'b.jpg', 'c.jpg'],
    ],
    ['an svg', '<image href="a.jpg"/><feImage xlink:href="b.png"/>', ['a.jpg', 'b.png']],
    ['an attribute of an svg', '<path mask="url(m.svg)" fill="url(#own)">', ['m.svg']],
    ['a style', '<style>a{background:url( "a.png" )}</style>', ['a.png']],
    ['a style attribute', `<p style="background:url('a.png')">`, ['a.png']],
    ['a linked stylesheet', '<link rel="stylesheet" href="style.css">', ['style.css']],
    ['a preview picture', '<meta property="og:image" content="a.jpg">', ['a.jpg']],
    ['the same twice', '<img src="a.jpg"><img src="a.jpg">', ['a.jpg']],
  ])('finds %s', (_, html, expected) => expect(addressesIn(html)).toEqual(expected));

  it.each([
    ['a comment', '<!-- <img src="a.jpg"> -->'],
    ['a link', '<a href="https://example.com/a.jpg">a.jpg</a><a href="#top">'],
    ['text', '<title><img src="a.jpg"></title><p>url(a.png)</p>'],
    ['a part of the page', '<use href="#sun"/><style>a{filter:url(#shadow)}</style>'],
    ['data in css', `<style>a{background:url("data:image/svg+xml,%3Csvg xmlns='x'%3E")}</style>`],
    ['a comment in css', '<style>/* url(a.png) */ a{content:"url(b.png)"}</style>'],
    ['another link', '<link rel="canonical" href="https://example.com">'],
  ])('leaves out %s', (_, html) => expect(addressesIn(html)).toEqual([]));

  it('stays quick over a big document that is broken', () => {
    const start = Date.now();
    addressesIn('<img alt="'.repeat(20000));
    addressesIn(`<style>${'url('.repeat(50000)}`);
    addressesIn('<p title=\'"'.repeat(20000));
    addressesIn(`<img srcset="${', '.repeat(100000)}">`);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

it('reads where a tag is, with what is in a style', () => {
  const html = '<p><style media=print>a > b {}</style><i>';
  const style = readTags(html)[1];
  expect(style).toMatchObject({ name: 'style', attributes: { media: 'print' }, text: 'a > b {}' });
  expect(html.slice(style.start, style.end)).toBe('<style media=print>a > b {}</style>');
  expect(readTags(html).map(({ name }) => name)).toEqual(['p', 'style', 'i']);
});

it('changes the addresses in css, and nothing else', () => {
  const css = `@import "a.css"; a{background:url(b.png),URL('c d.png');content:"e.png"}
    /* url(f.png) */ b{background:image-set("g.png" type("image/png") 1x, url(h.png) 2x) "i"}`;
  expect(mapCssAddresses(css, (address) => `x/${address}`)).toBe(
    `@import "x/a.css"; a{background:url("x/b.png"),url("x/c d.png");content:"e.png"}
    /* url(f.png) */ b{background:image-set("x/g.png" type("image/png") 1x, url("x/h.png") 2x) "i"}`
  );
  expect(mapCssAddresses(String.raw`url(a\.png)`, (address) => address)).toBe('url("a.png")');
  expect(mapCssAddresses('url(a)', () => 'say "hi"')).toBe(String.raw`url("say \"hi\"")`);
});

it.each([
  ['a.jpg 1x, b.jpg 2x', ['a.jpg 1x', 'b.jpg 2x']],
  ['a.jpg, b.jpg', ['a.jpg ', 'b.jpg ']],
  [' a,b.jpg 100w ', ['a,b.jpg 100w']],
  ['data:image/png;base64,AA 2x', ['data:image/png;base64,AA 2x']],
  [' , ', []],
])('reads the srcset %j', (srcset, expected) =>
  expect(readSrcset(srcset).map(({ address, size }) => `${address} ${size}`)).toEqual(expected)
);

it('finds a file as the server does', () => {
  const files = [file('images/a b.jpg'), file('100%.jpg')];
  for (const address of ['images/a b.jpg', './images/a b.jpg', ' images/a%20b.jpg '])
    expect(findPageFile(files, address)?.name).toBe('images/a b.jpg');
  expect(findPageFile(files, '100%.jpg')?.name).toBe('100%.jpg');
  expect(findPageFile(files, 'Images/a b.jpg')).toBeUndefined();
});

describe('problemsOfPage', () => {
  it('has none for a page with just the files it uses', async () => {
    const html = '<h1>Hi</h1><img src="images/a.jpg"><style>a{background:url(./b.png)}</style>';
    expect(await problemsOfPage(page(html, 'images/a.jpg', 'b.png'))).toEqual([]);
  });

  it.each([
    ['is empty', page(' '), 'The document is empty'],
    [
      'uses a missing file',
      page('<img src="a.jpg">'),
      "The document uses a.jpg, which isn't among",
    ],
    ['has a file too many', page('<p>', 'a.jpg'), "The file a.jpg isn't used in the document"],
    [
      'has a name twice',
      page('<img src="a.jpg">', 'a.jpg', 'a.jpg'),
      'Two files have the name a.jpg',
    ],
    [
      'loads another website',
      page('<img src="https://x.example/a.gif">'),
      'The document loads https://x.example/a.gif',
    ],
    [
      'loads it without a scheme',
      page('<img src="//x.example/a.gif">'),
      'The document loads //x.example/a.gif',
    ],
    ['imports css', page('<style>@import "a.css";</style>'), 'The document uses a.css'],
    [
      'has a picture in the html',
      page('<img src="data:image/png;base64,AA">'),
      'A picture is written into',
    ],
  ])('says when it %s', async (_, bad, problem) => {
    expect(await problemsOfPage(bad)).toEqual([expect.stringContaining(problem)]);
  });

  it('counts bytes and files', async () => {
    expect(await problemsOfPage(page('æ'.repeat(MAX_DOCUMENT_BYTES / 2)))).toEqual([]);
    expect(await problemsOfPage(page('æ'.repeat(MAX_DOCUMENT_BYTES / 2) + 'a'))).toEqual([
      'The document is 513 KB, and the most is 512 KB',
    ]);
    const names = Array.from({ length: 25 }, (_, i) => `${i}.jpg`);
    const html = names.map((name) => `<img src="${name}">`).join('');
    expect(await problemsOfPage(page(html, ...names))).toEqual([
      'The page has 25 files, and the most is 24',
    ]);
  });

  it.each([
    ['<svg><script>x()</script></svg>', false],
    ['<svg onload="x()"/>', false],
    ['<svg><a xlink:href="javascript:x()"/></svg>', false],
    ['<svg><foreignObject><p>x</p></foreignObject></svg>', false],
    ['<svg><title>on the road</title><path d="M0 0" fill="url(#a)"/></svg>', true],
  ])('takes a drawing without script only: %s', async (svg, isFine) => {
    const content = new Blob([svg], { type: 'image/svg+xml' });
    const files = [{ name: 'a.svg', content }];
    expect(await problemsOfPage({ document: '<img src="a.svg">', files })).toEqual(
      isFine ? [] : ['The drawing a.svg has script in it']
    );
  });
});
