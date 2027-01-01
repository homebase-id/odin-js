import { base64ToUint8Array, stringToUint8Array } from '../../helpers/DataUtil';

/** A file of a free page, by the name the document calls it, such as `images/cow.jpg` */
export type FreePageFile = { name: string; content: Blob };
/** One HTML document with its css in it, and the files it uses; the website's FREE-PAGE.md says what it can have */
export type FreePage = { document: string; files: FreePageFile[] };

// The server's own limit
export const MAX_DOCUMENT_BYTES = 512 * 1024;
export const MAX_PAGE_FILES = 200;
// So that the list of the files stays within what the server reads
export const MAX_NAME_LENGTH = 200;

/** The files a page can have, by the end of their name */
export const PAGE_FILE_TYPES: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  otf: 'font/otf',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

/** What the server leaves out of a document; everything else it doesn't know goes the second way */
export const LEFT_OUT = {
  withContent:
    'script template iframe frame frameset noframes object embed applet noembed xmp plaintext listing textarea select datalist dialog canvas video audio map math base foreignObject animate animateMotion animateTransform set'.split(
      ' '
    ),
  tagsOnly:
    'form fieldset legend label button input output progress meter noscript center font big marquee'.split(
      ' '
    ),
};

export type HtmlTag = {
  name: string;
  attributes: Record<string, string>;
  /** What is in a style, script, title or textarea, which holds no tags */
  text: string;
  start: number;
  end: number;
};

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const decode = (value: string) =>
  value.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|quot|apos|lt|gt));/gi, (all, ten, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = ten ? Number(ten) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

// A tag that never ends takes the rest of the document with it, as in a browser
const HTML_TAGS =
  /<!--[\s\S]*?(?:-->|$)|<([a-z][^\s/>]*)((?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^"'>])*)(>|$)/gi;
const XML_TAGS =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<([^\s/>!?][^\s/>]*)((?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^"'>])*)(>|$)/g;

/** The opening tags of a document. Enough to find what it uses, not to tell what is safe: that is the server's. */
export const readTags = (html: string, isXml?: boolean): HtmlTag[] => {
  const tags: HtmlTag[] = [];
  const tag = new RegExp(isXml ? XML_TAGS : HTML_TAGS);
  for (let match = tag.exec(html); match; match = tag.exec(html)) {
    if (!match[3]) continue;
    const name = match[1].toLowerCase();
    const attributes: Record<string, string> = {};
    const attribute = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
    for (const [, key, double, single, bare] of match[2].matchAll(attribute))
      attributes[key.toLowerCase()] ??= decode(double ?? single ?? bare ?? '');

    let text = '';
    if (!isXml && ['style', 'script', 'title', 'textarea'].includes(name)) {
      const close = new RegExp(`</${name}[^>]*>|$`, 'i').exec(html.slice(tag.lastIndex));
      text = html.slice(tag.lastIndex, tag.lastIndex + (close?.index ?? 0));
      tag.lastIndex += text.length + (close?.[0].length ?? 0);
    }
    tags.push({ name, attributes, text, start: match.index, end: tag.lastIndex });
  }
  return tags;
};

// As css itself reads: a string ends with its line, and a url() with a quote or bracket too many is nothing up to its )
const CSS_TOKENS =
  /\/\*[\s\S]*?(?:\*\/|$)|\burl\(\s*(?:"((?:[^"\\\n]|\\[\s\S])*)"|'((?:[^'\\\n]|\\[\s\S])*)'|((?:[^\\"'()\s]|\\[\s\S])*))\s*\)|\burl\((?!\s*["'])(?:[^)\\]|\\[\s\S])*(?:\)|$)|((?:image-set|\burl|\bsrc|\bimage)\()|(\()|(\))|(@import)|(;)|"((?:[^"\\\n]|\\[\s\S])*)(?:"|$|(?=\n))|'((?:[^'\\\n]|\\[\s\S])*)(?:'|$|(?=\n))/gi;
const cssText = (value: string) =>
  value.replace(/\\(?:([\da-f]{1,6})\s?|([\s\S]))/gi, (_, hex, char) =>
    hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char === '\n' ? '' : char
  );
// The < too: in a <style> it could end it
const cssString = (value: string) =>
  `"${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ').replace(/</g, '\\3c ')}"`;

// Letters as letters: an address can hide behind u\72l(
const withLetters = (css: string) =>
  css.replace(/\\(?:([\da-f]{1,6})\s?|[\s\S])/gi, (all, hex) => {
    const letter = hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : all[1];
    return /^[a-z]$/i.test(letter) ? letter : all;
  });

/** The css with every address it would load, `@import` too, as `change` returns it */
export const mapCssAddresses = (css: string, change: (address: string) => string): string => {
  // For every bracket that is open, whether a string in it is an address, as it is in an image-set()
  const open: boolean[] = [];
  let isImport = false;
  return withLetters(css.replace(/\r\n?|\f/g, '\n')).replace(
    CSS_TOKENS,
    (all, ...groups: (string | undefined)[]) => {
      const [double, single, bare, imageSet, bracket, close, atImport, semicolon, text, otherText] =
        groups;
      const address = double ?? single ?? bare;
      if (address !== undefined) return `url(${cssString(change(cssText(address)))})`;
      if (imageSet || bracket) open.push(!!imageSet);
      if (close) open.pop();
      if (atImport) isImport = true;
      if (semicolon) isImport = false;
      const string = text ?? otherText;
      if (string === undefined || !(isImport || open[open.length - 1])) return all;
      return cssString(change(cssText(string)));
    }
  );
};

const addressesInCss = (css: string) => {
  const addresses: string[] = [];
  mapCssAddresses(css, (address) => (addresses.push(address.trim()), address));
  // A part of the document itself loads nothing
  return addresses.filter((address) => !address.startsWith('#'));
};

/** The candidates of a srcset. An address goes on to the next space, and may have commas in it. */
export const readSrcset = (srcset: string): { address: string; size: string }[] => {
  const candidates: { address: string; size: string }[] = [];
  const candidate = /[\s,]*(\S+)/y;
  for (let match = candidate.exec(srcset); match; match = candidate.exec(srcset)) {
    let size = '';
    if (!match[1].endsWith(',')) {
      const comma = srcset.indexOf(',', candidate.lastIndex);
      const end = comma < 0 ? srcset.length : comma;
      size = srcset.slice(candidate.lastIndex, end).trim();
      candidate.lastIndex = end;
    }
    const address = match[1].replace(/,+$/, '');
    if (address) candidates.push({ address, size });
  }
  return candidates;
};

/** Whether it is a `<link>` to a stylesheet */
export const isStylesheet = ({ name, attributes }: HtmlTag) =>
  name === 'link' && /(^|\s)stylesheet(\s|$)/i.test(attributes.rel ?? '');

/** Everything a browser would load for the document, by the address the document calls it, but for its stylesheets */
export const addressesIn = (document: string): string[] => {
  const addresses = readTags(document).flatMap(({ name, attributes, text }) => {
    const { src, srcset, href, content, property } = attributes;
    const own = [
      ...(name === 'img' ? [src] : []),
      ...(name === 'img' || name === 'source'
        ? readSrcset(srcset ?? '').map(({ address }) => address)
        : []),
      ...(['image', 'feimage', 'use'].includes(name) ? [href, attributes['xlink:href']] : []),
      ...(name === 'meta' && /^og:image(:(secure_)?url)?$/i.test(property ?? '') ? [content] : []),
    ].filter((address): address is string => !!address && !address.trim().startsWith('#'));
    // An svg names a file in many attributes, such as fill and mask
    const css = Object.entries(attributes).filter(
      ([key, value]) => key === 'style' || /[\\(]/.test(value)
    );
    return [
      ...own.map((address) => address.trim()),
      ...(name === 'style' ? addressesInCss(text) : []),
      ...css.flatMap(([, value]) => addressesInCss(value)),
    ];
  });
  return [...new Set(addresses)];
};

/** Where the links of the document go, and those in its drawings */
export const linksIn = (document: string): string[] => {
  const links = readTags(document)
    .filter(({ name }) => name === 'a')
    .map(({ attributes }) => (attributes.href ?? attributes['xlink:href'] ?? '').trim());
  return [...new Set(links)].filter((link) => !!link);
};

/** An address that names its website, or anything else that is no file of the page */
export const isOutside = (address: string) => /^([a-z][a-z\d+.-]*:|\/\/)/i.test(address.trim());

const unescaped = (name: string) => {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
/** The names a file can have that the document means with an address, as the server reads it: `./a%20b.jpg?v=2` */
export const fileNamesOf = (address: string): string[] => {
  const name = address.trim().split(/[?#]/)[0];
  return [...new Set([name, unescaped(name)].map((each) => each.replace(/^\.\//, '')))];
};
export const findPageFile = <T extends { name: string }>(files: T[], address: string) =>
  fileNamesOf(address)
    .map((name) => files.find((file) => file.name === name))
    .find((file) => !!file);

const XML_PLAIN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g;
const RASTER = 'data:image/(?:png|jpe?g|gif|webp|avif)[;,]';
/**
 * Why a drawing can't be in a page, or undefined. In the page it is a picture, which runs and loads nothing. But anyone
 * can open the file itself, and Firefox opens one that css names with a part (`url(a.svg#blur)`) as a document of its
 * own, past the rule the page is sent with. So it may only name parts of itself, and in a file also pictures in it.
 */
const problemOfSvg = (svg: string, isFile: boolean): string | undefined => {
  if (/<!(DOCTYPE|ENTITY)/i.test(svg)) return 'a DOCTYPE in it';
  if (/<\?(?!xml\s)/i.test(svg) || /<\?xml[^>]*encoding\s*=\s*["'](?!utf-8["'])/i.test(svg))
    return 'an instruction (<?...?>) or another encoding in it';
  if (!/>\s*$/.test(svg)) return 'no end: write # as %23 in an address';
  const text = decode(svg);
  // Every & that is left has to be one that was written as &amp;, or in a comment or CDATA, where it is only itself
  const withoutPlain = svg.replace(XML_PLAIN, '').replace(/&(amp|#0*38|#x0*26);/gi, '');
  if (decode(withoutPlain).includes('&')) return 'an unknown & in it';

  const isOwnPart = (address: string) =>
    new RegExp(isFile ? `^(#|${RASTER})` : '^#', 'i').test(address.trim());
  const tags = readTags(svg, true);
  if (tags[0]?.name.replace(/^.*:/, '') !== 'svg') return 'no <svg> in it';
  for (const { name, attributes } of tags) {
    const element = name.replace(/^.*:/, '');
    if (/^(script|foreignobject|handler|listener|link)$/.test(element)) return `<${name}> in it`;
    if (element === 'style' && !isFile) return 'a <style> in it';
    for (const [key, value] of Object.entries(attributes)) {
      const attribute = key.replace(/^.*:/, '');
      if (attribute.startsWith('on')) return `${key} in it`;
      if (['href', 'src'].includes(attribute) ? !isOwnPart(value) : key === 'xml:base')
        return `an address in it (${value.slice(0, 60)})`;
      if (/^attributename$/.test(attribute) && /(href|src)$/i.test(value.trim()))
        return `<${name}> of an address in it`;
      if (key.startsWith('xmlns') && /xhtml/i.test(value)) return 'html in it';
    }
  }
  // Its css, wherever it is
  const loads = new RegExp(
    `@import|\\b(image-set|src|image)\\(|url\\((?!\\s*["']?\\s*(#${isFile ? `|${RASTER}` : ''}))`,
    'i'
  );
  return loads.test(withLetters(text)) ? 'an address in its css' : undefined;
};

const utf8 = (bytes: Uint8Array) => {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
};
/** Why a file can't be in a page, or undefined */
export const problemOfPageFile = async ({ content }: FreePageFile): Promise<string | undefined> => {
  if (!Object.values(PAGE_FILE_TYPES).includes(content.type)) return 'no type a page can have';
  if (content.type !== PAGE_FILE_TYPES.svg) return undefined;
  const svg = utf8(new Uint8Array(await content.arrayBuffer()));
  return svg === undefined ? 'text that isn’t UTF-8' : problemOfSvg(svg, true);
};

/** What is wrong with the files of a page, by name */
export const problemsOfFiles = async (files: FreePageFile[]): Promise<string[]> => {
  const problems = new Set<string>();
  for (const file of files) {
    const problem = await problemOfPageFile(file);
    if (problem) problems.add(`The file ${file.name} has ${problem}`);
  }
  return [...problems];
};

// As a browser does: a % that starts nothing stays, and the rest is decoded all the same
const percentDecoded = (text: string) => {
  const bytes = stringToUint8Array(text);
  const decoded: number[] = [];
  for (let at = 0; at < bytes.length; at++) {
    const hex = bytes[at] === 0x25 ? String.fromCharCode(...bytes.slice(at + 1, at + 3)) : '';
    if (/^[\da-f]{2}$/i.test(hex)) {
      decoded.push(parseInt(hex, 16));
      at += 2;
    } else decoded.push(bytes[at]);
  }
  return new Uint8Array(decoded);
};
const PICTURE_OR_FONT =
  /^data:(?:image\/(svg\+xml)|(?:image|font)\/[a-z\d.-]+)(?:;(?:charset=)?utf-?8)*(;base64)?,/i;
/** Why a picture or font can't be written into the css as this address, or undefined */
const problemOfData = (address: string): string | undefined => {
  const data = PICTURE_OR_FONT.exec(address);
  if (!data) return 'no picture or font in it';
  if (!data[1]) return undefined;
  const written = utf8(percentDecoded(address.slice(data[0].length)));
  try {
    const svg = data[2] ? utf8(base64ToUint8Array((written ?? '').replace(/\s/g, ''))) : written;
    return svg === undefined ? 'text that isn’t UTF-8' : problemOfSvg(svg, false);
  } catch {
    return 'no base64 in it';
  }
};
/** A picture or font written into the css, as the server keeps it: without a part, and undefined when it could load anything */
export const cleanDataAddress = (address: string): string | undefined => {
  const [whole] = address.trim().split('#');
  return problemOfData(whole) ? undefined : whole;
};

const size = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;

const isPictureInData = ({ name, attributes }: HtmlTag) =>
  ['img', 'source', 'image', 'feimage'].includes(name) &&
  ['src', 'srcset', 'href', 'xlink:href'].some((key) => /^\s*data:/i.test(attributes[key] ?? ''));

/** What is wrong with a document and the names of its files, whatever is in them; empty when it can be saved */
export const problemsOfDocument = (document: string, names: string[]): string[] => {
  const files = names.map((name) => ({ name }));
  const problems: string[] = [];
  const bytes = stringToUint8Array(document).length;
  if (!document.trim()) problems.push('The document is empty');
  if (bytes > MAX_DOCUMENT_BYTES)
    problems.push(`The document is ${size(bytes)}, and the most is ${size(MAX_DOCUMENT_BYTES)}`);
  if (files.length > MAX_PAGE_FILES)
    problems.push(`The page has ${files.length} files, and the most is ${MAX_PAGE_FILES}`);

  const used = new Set<string>();
  for (const { attributes } of readTags(document).filter(isStylesheet))
    problems.push(`The document links the stylesheet ${attributes.href}: put its css in a <style>`);
  for (const link of linksIn(document)) {
    const file = findPageFile(files, link);
    if (file) used.add(file.name);
  }
  for (const address of addressesIn(document)) {
    const file = findPageFile(files, address);
    if (file) used.add(file.name);
    else if (!address) problems.push('The document has an empty address, such as url()');
    else if (/^data:/i.test(address)) {
      const problem = problemOfData(address.split('#')[0]);
      if (problem) problems.push(`${address.slice(0, 60)}... in the document has ${problem}`);
    } else if (isOutside(address))
      problems.push(`The document loads ${address}: a page can only use files of its own`);
    else problems.push(`The document uses ${address}, which isn't among its files`);
  }
  if (readTags(document).some(isPictureInData))
    problems.push('A picture is written into the html as data: put it in a file of its own');
  names.forEach((name, index) => {
    if (name.length > MAX_NAME_LENGTH)
      problems.push(
        `The name ${name.slice(0, 60)}... is longer than ${MAX_NAME_LENGTH} characters`
      );
    else if (names.indexOf(name) !== index) problems.push(`Two files have the name ${name}`);
    else if (!used.has(name)) problems.push(`The file ${name} isn't used in the document`);
  });
  return [...new Set(problems)];
};

/** Why a page can't be saved, in words for whoever made it; empty when it can */
export const problemsOfPage = async ({ document, files }: FreePage): Promise<string[]> => [
  ...problemsOfDocument(
    document,
    files.map(({ name }) => name)
  ),
  ...(await problemsOfFiles(files)),
];
