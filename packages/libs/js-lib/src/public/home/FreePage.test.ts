import { describe, expect, it } from 'vitest';
import { stringToUint8Array, uint8ArrayToBase64 } from '../../helpers/DataUtil';
import {
  addressesIn,
  cleanDataAddress,
  findPageFile,
  linksIn,
  mapCssAddresses,
  MAX_DOCUMENT_BYTES,
  problemOfPageFile,
  problemsOfPage,
  readSrcset,
  readTags,
} from './FreePage';

const file = (name: string) => ({ name, content: new Blob(['x'], { type: 'image/png' }) });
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
    [
      'data in css',
      '<style>a{background:url("data:image/png;base64,AA")}</style>',
      ['data:image/png;base64,AA'],
    ],
    ['a preview picture', '<meta property="og:image" content="a.jpg">', ['a.jpg']],
    ['the same twice', '<img src="a.jpg"><img src="a.jpg">', ['a.jpg']],
  ])('finds %s', (_, html, expected) => expect(addressesIn(html)).toEqual(expected));

  it.each([
    ['a comment', '<!-- <img src="a.jpg"> -->'],
    ['a link', '<a href="https://example.com/a.jpg">a.jpg</a><a href="#top">'],
    ['text', '<title><img src="a.jpg"></title><p>url(a.png)</p>'],
    ['a part of the page', '<use href="#sun"/><style>a{filter:url(#shadow)}</style>'],
    ['a comment in css', '<style>/* url(a.png) */ a{content:"url(b.png)"}</style>'],
    [
      'the head’s links',
      '<link rel="canonical" href="https://example.com"><link rel=stylesheet href=a.css>',
    ],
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
  ['a string that ends with its line', 'a{content:"\n;b:url(X)}'],
  ['the same with an escaped line', 'a{content:"\\\r\n";b:url(X)}'],
  ['a url with a quote too many', `a{b:url(x"y);c:url(X)}`],
  ['a url with a bracket too many', `a{b:url(x(y);c:url(X)}`],
  ['a url with more in it', 'a{b:url("X" more)}'],
  ['an escaped name', String.raw`a{b:\75 r\l("X")}`],
  ['an escaped backslash', String.raw`a{content:"\\";b:url(X)}`],
  ['a comment that looks like a string', `a{/* " */b:url(X)}`],
  ['a function to come', 'a{b:src("X")}'],
  ['capitals', 'a{b:URL(X)}'],
])('finds an address after %s', (_, css) => {
  const found: string[] = [];
  const mapped = mapCssAddresses(css, (address) => (found.push(address), 'kept'));
  expect(found).toContain('X');
  expect(mapped).not.toContain('X');
});

it('never writes what could end a style', () => {
  const css = mapCssAddresses(String.raw`a{b:url("\3c/style>")}`, (address) => address);
  expect(css).toBe(String.raw`a{b:url("\3c /style>")}`);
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
  for (const address of ['images/a b.jpg', './images/a%20b.jpg', ' images/a%20b.jpg?v=2#x '])
    expect(findPageFile(files, address)?.name).toBe('images/a b.jpg');
  expect(findPageFile(files, '100%.jpg')?.name).toBe('100%.jpg');
  expect(findPageFile(files, 'Images/a b.jpg')).toBeUndefined();
});

describe('problemsOfPage', () => {
  it('takes a file that only a link goes to', async () => {
    const html =
      '<a href="./images/big.jpg?x"><img src="small.jpg"></a><svg><a xlink:href="c.jpg"/></svg>';
    expect(await problemsOfPage(page(html, 'images/big.jpg', 'small.jpg', 'c.jpg'))).toEqual([]);
    // A link to anything else is one to follow
    expect(await problemsOfPage(page('<a href="images/gone.jpg">x</a>'))).toEqual([]);
    expect(linksIn(`${html}<a href=" #x "><a name=y>`)).toEqual([
      './images/big.jpg?x',
      'c.jpg',
      '#x',
    ]);
  });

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
    [
      'links css',
      page('<link rel=stylesheet href=a.css>'),
      'The document links the stylesheet a.css',
    ],
    [
      'has a drawing in css that loads',
      page('<style>a{mask:url("data:image/svg+xml,<svg><image href=\'//x\'/></svg>#m")}</style>'),
      'in the document has an address in it (//x)',
    ],
    [
      'has an empty address',
      page('<style>a{background:url()}</style>'),
      'The document has an empty address',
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
    const names = Array.from({ length: 201 }, (_, i) => `${i}.jpg`);
    const html = names.map((name) => `<img src="${name}">`).join('');
    expect(await problemsOfPage(page(html, ...names))).toEqual([
      'The page has 201 files, and the most is 200',
    ]);
    const long = `${'n'.repeat(197)}.jpg`;
    expect(await problemsOfPage(page(`<img src="${long}">`, long))).toEqual([
      `The name ${'n'.repeat(60)}... is longer than 200 characters`,
    ]);
  });

  it('takes files of the types a page can have', async () => {
    const problems = await problemsOfPage({
      document: '<img src="a.ico"><img src="b.woff2">',
      files: [
        { name: 'a.ico', content: new Blob(['x'], { type: 'image/x-icon' }) },
        { name: 'b.woff2', content: new Blob(['x'], { type: 'font/woff2' }) },
      ],
    });
    expect(problems).toEqual(['The file a.ico has no type a page can have']);
  });
});

describe('a drawing', () => {
  const START = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">`;
  const drawing = (inside: string) => `${START}${inside}<filter id="f"/></svg>`;
  const asFile = (svg: string | Uint8Array) =>
    problemOfPageFile({ name: 'a.svg', content: new Blob([svg], { type: 'image/svg+xml' }) });
  const addresses = (svg: string) => [
    `data:image/svg+xml,${svg.replaceAll('#', '%23')}`,
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    `DATA:IMAGE/SVG+XML;BASE64,${uint8ArrayToBase64(stringToUint8Array(svg))}`,
    `data:image/svg+xml;base64,${encodeURIComponent(uint8ArrayToBase64(stringToUint8Array(svg)))}`,
  ];

  // As in the server's tests
  it.each([
    drawing('<style>@import url(//evil);</style>'),
    drawing('<style>@import "//evil";</style>'),
    drawing('<style><![CDATA[a{fill:url(//evil)}]]></style>'),
    drawing(String.raw`<style>a{fill:u\72l(//evil)}</style>`),
    drawing('<style>a{background:image-set("//evil" 1x)}</style>'),
    drawing('<style>a{fill:&#117;rl(//evil)}</style>'),
    drawing('<rect fill="&#0000000000117;rl(//evil#x)"/>'),
    drawing('<rect fill="&#x00000000000075;rl(//evil#x)"/>'),
    drawing('<image href="&#0000000000047;/evil"/>'),
    drawing('<text>&evil;</text>'),
    drawing('<text>&#9999999999;</text>'),
    drawing('<title><style>@import url(//evil)</style></title>'),
    drawing('<rect style="mask:url(//evil)"/>'),
    drawing(String.raw`<rect style="mask:u\72l(//evil)"/>`),
    drawing('<rect fill="url(//evil#x)"/>'),
    drawing('<rect fill="&#117;rl(//evil#x)"/>'),
    drawing('<image href="//evil"/>'),
    drawing('<image xlink:href="&#47;/evil"/>'),
    drawing('<use href="//evil#x"/>'),
    drawing('<feImage href="//evil"/>'),
    drawing('<a href="//evil"><rect/></a>'),
    drawing('<a xlink:href="javascript:x()"/>'),
    drawing('<rect onload="x()"/>'),
    drawing('<script>x()</script>'),
    drawing('<style/><script>x()</script>'),
    drawing('<![CDATA[<!--]]><script>x()</script><!-- -->'),
    drawing('<x:script xmlns:x="http://www.w3.org/2000/svg">x()</x:script>'),
    drawing('<é:script xmlns:é="http://www.w3.org/2000/svg">x()</é:script>'),
    drawing('<animate attributeName="href" to="//evil"/>'),
    drawing('<foreignObject><p>x</p></foreignObject>'),
    drawing('<link xmlns="http://www.w3.org/1999/xhtml" rel="stylesheet" href="//evil"/>'),
    drawing('<h:style xmlns:h="http://www.w3.org/1999/xhtml">a{}</h:style>'),
    drawing('<g xml:base="//evil"/>'),
    `<?xml-stylesheet href="//evil"?>${drawing('')}`,
    `<!DOCTYPE svg SYSTEM "//evil">${drawing('')}`,
    `<!DOCTYPE svg [<!ENTITY x SYSTEM "//evil">]>${drawing('<text>&x;</text>')}`,
    `<?xml version="1.0" encoding="utf-7"?>${drawing('')}`,
    '<html xmlns="http://www.w3.org/1999/xhtml"><svg></svg></html>',
  ])('is refused when it runs or loads anything: %s', async (svg) => {
    expect(await asFile(svg)).toBeDefined();
    // A % that starts nothing doesn't stop a browser from reading the rest
    const [plain, ...more] = addresses(svg);
    for (const address of [plain, `${plain}<!--%zz-->`, ...more]) {
      expect(cleanDataAddress(address), address).toBeUndefined();
      expect(cleanDataAddress(`${address}#f`), address).toBeUndefined();
    }
  });

  it('is refused in another encoding, which could hide what it says', async () => {
    const svg = drawing('<script>x()</script>');
    const wide = new Uint8Array([...svg].flatMap((letter) => [letter.charCodeAt(0), 0]));
    expect(await asFile(wide)).toContain('UTF-8');
    expect(
      cleanDataAddress(`data:image/svg+xml;base64,${uint8ArrayToBase64(wide)}`)
    ).toBeUndefined();
    expect(cleanDataAddress('data:image/svg+xml;charset=utf-7,<svg></svg>')).toBeUndefined();
    expect(cleanDataAddress('data:image/svg+xml;base64,%%%')).toBeUndefined();
  });

  it.each([
    `<path d="M2 6C90 2" fill="none" stroke="#5d412b" vector-effect="non-scaling-stroke"/>`,
    `<linearGradient id="g"/><rect id="r" fill="url(#g)" style="opacity:.5"/><use xlink:href="#r"/>`,
    `<text>on the road, 5 &gt; 4 &amp; back &#38; &#x0026; &quot;</text><!-- <script> -->`,
    `<!-- salt & pepper --><text><![CDATA[salt & pepper <!-- ]]>and more</text><!-- &x; -->`,
    `<linearGradient id="a"/><rect style="fill:url(&quot;#a&quot;)"/><rect fill="url(&#39;#a&#39;)"/>`,
  ])('is taken when it names parts of itself only: %s', async (inside) => {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${drawing(inside)}`;
    expect(await asFile(svg)).toBeUndefined();
    for (const address of addresses(svg)) {
      expect(cleanDataAddress(address)).toBe(address);
      // A part of it would open it as a document of its own
      expect(cleanDataAddress(`${address}#f`)).toBe(address);
    }
  });

  it('may have css and pictures of its own in a file, and not in an address', async () => {
    for (const inside of [
      '<style>.a{fill:url(#g)} @media (min-width:9px){.a{color:red}}</style>',
      '<image href="data:image/png;base64,AA"/>',
    ]) {
      expect(await asFile(drawing(inside))).toBeUndefined();
      expect(cleanDataAddress(addresses(drawing(inside))[0])).toBeUndefined();
    }
  });

  it('is refused when a # cuts it off', () => {
    expect(cleanDataAddress('data:image/svg+xml,<svg fill="#fff"></svg>')).toBeUndefined();
    expect(cleanDataAddress('data:image/png;base64,AA#x')).toBe('data:image/png;base64,AA');
    expect(cleanDataAddress('data:text/css,a{}')).toBeUndefined();
  });
});
