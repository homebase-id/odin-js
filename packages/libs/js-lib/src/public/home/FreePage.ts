import { stringToUint8Array } from '../../helpers/DataUtil';

/** A file of a free page, by the name the document calls it, such as `images/cow.jpg` */
export type FreePageFile = { name: string; content: Blob };
/** One HTML document with its css in it, and the files it uses; the website's FREE-PAGE.md says what it can have */
export type FreePage = { document: string; files: FreePageFile[] };

// The server's own limits
export const MAX_DOCUMENT_BYTES = 512 * 1024;
export const MAX_PAGE_FILES = 24;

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
  value.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|quot|apos|lt|gt));/gi,
    (all, ten, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()];
      const code = ten ? Number(ten) : parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
  );

/** The opening tags of a document. Enough to find what it uses, not to tell what is safe: that is the server's. */
export const readTags = (html: string): HtmlTag[] => {
  const tags: HtmlTag[] = [];
  // A tag that never ends takes the rest of the document with it, as in a browser
  const tag =
    /<!--[\s\S]*?(?:-->|$)|<([a-z][^\s/>]*)((?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^"'>])*)(>|$)/gi;
  for (let match = tag.exec(html); match; match = tag.exec(html)) {
    if (!match[3]) continue;
    const name = match[1].toLowerCase();
    const attributes: Record<string, string> = {};
    const attribute = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
    for (const [, key, double, single, bare] of match[2].matchAll(attribute))
      attributes[key.toLowerCase()] ??= decode(double ?? single ?? bare ?? '');

    let text = '';
    if (['style', 'script', 'title', 'textarea'].includes(name)) {
      const close = new RegExp(`</${name}[^>]*>|$`, 'i').exec(html.slice(tag.lastIndex));
      text = html.slice(tag.lastIndex, tag.lastIndex + (close?.index ?? 0));
      tag.lastIndex += text.length + (close?.[0].length ?? 0);
    }
    tags.push({ name, attributes, text, start: match.index, end: tag.lastIndex });
  }
  return tags;
};

const CSS_TOKENS =
  /\/\*[\s\S]*?(?:\*\/|$)|url\(\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|((?:[^\\"'()\s]|\\[\s\S])*))\s*\)|(image-set\()|(\()|(\))|(@import)|(;)|"((?:[^"\\]|\\[\s\S])*)(?:"|$)|'((?:[^'\\]|\\[\s\S])*)(?:'|$)/gi;
const cssText = (value: string) =>
  value.replace(/\\(?:([\da-f]{1,6})\s?|([\s\S]))/gi, (_, hex, char) =>
    hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char === '\n' ? '' : char
  );
const cssString = (value: string) => `"${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

/** The css with every address it would load, `@import` too, as `change` returns it */
export const mapCssAddresses = (css: string, change: (address: string) => string): string => {
  // For every bracket that is open, whether a string in it is an address, as it is in an image-set()
  const open: boolean[] = [];
  let isImport = false;
  return css.replace(CSS_TOKENS, (all, ...groups: (string | undefined)[]) => {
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
  });
};

const addressesInCss = (css: string) => {
  const addresses: string[] = [];
  mapCssAddresses(css, (address) => (addresses.push(address), address));
  // A picture or font written into the css, or a part of the document itself
  return addresses.filter((address) => !/^(#|data:(image|font)\/)/i.test(address.trim()));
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

/** Everything a browser would load for the document, by the address the document calls it */
export const addressesIn = (document: string): string[] => {
  const addresses = readTags(document).flatMap(({ name, attributes, text }) => {
    const { src, srcset, href, content, property, rel } = attributes;
    const own = [
      ...(name === 'img' ? [src] : []),
      ...(name === 'img' || name === 'source'
        ? readSrcset(srcset ?? '').map(({ address }) => address)
        : []),
      ...(['image', 'feimage', 'use'].includes(name) ? [href, attributes['xlink:href']] : []),
      ...(name === 'link' && /(^|\s)stylesheet(\s|$)/i.test(rel ?? '') ? [href] : []),
      ...(name === 'meta' && /^og:image(:(secure_)?url)?$/i.test(property ?? '') ? [content] : []),
    ].filter((address): address is string => !!address && !address.trim().startsWith('#'));
    // An svg names a file in many attributes, such as fill and mask
    const css = Object.entries(attributes).filter(
      ([key, value]) => key === 'style' || /url\(/i.test(value)
    );
    return [
      ...own,
      ...(name === 'style' ? addressesInCss(text) : []),
      ...css.flatMap(([, value]) => addressesInCss(value)),
    ];
  });
  return [...new Set(addresses.map((address) => address.trim()))];
};

const withoutDot = (name: string) => name.replace(/^\.\//, '');
const unescaped = (name: string) => {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
/** The file the document means with an address, as the server finds it */
export const findPageFile = <T extends { name: string }>(files: T[], address: string) => {
  const names = [withoutDot(address.trim()), withoutDot(unescaped(address.trim()))];
  return files.find(({ name }) => name === names[0]) ?? files.find(({ name }) => name === names[1]);
};

const size = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;

// In the page a drawing runs nothing, but anyone can open the file itself
const hasScript = (svg: string) =>
  readTags(svg).some(
    ({ name, attributes }) =>
      /(^|:)(script|foreignobject)$/.test(name) ||
      Object.entries(attributes).some(
        ([key, value]) => key.startsWith('on') || /^\s*(javascript|data:text)/i.test(value)
      )
  );

/** Why a page can't be saved, in words for whoever made it; empty when it can */
export const problemsOfPage = async ({ document, files }: FreePage): Promise<string[]> => {
  const problems: string[] = [];
  const bytes = stringToUint8Array(document).length;
  if (!document.trim()) problems.push('The document is empty');
  if (bytes > MAX_DOCUMENT_BYTES)
    problems.push(`The document is ${size(bytes)}, and the most is ${size(MAX_DOCUMENT_BYTES)}`);
  if (files.length > MAX_PAGE_FILES)
    problems.push(`The page has ${files.length} files, and the most is ${MAX_PAGE_FILES}`);

  const used = new Set<string>();
  for (const address of addressesIn(document)) {
    const file = findPageFile(files, address);
    if (file) used.add(file.name);
    else if (/^data:/i.test(address))
      problems.push(`A picture is written into the document as data: put it in a file of its own`);
    else if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(address))
      problems.push(`The document loads ${address}: a page can only use files of its own`);
    else problems.push(`The document uses ${address}, which isn't among its files`);
  }
  const names = files.map(({ name }) => name);
  names.forEach((name, index) => {
    if (names.indexOf(name) !== index) problems.push(`Two files have the name ${name}`);
    else if (!used.has(name)) problems.push(`The file ${name} isn't used in the document`);
  });
  for (const { name, content } of files)
    if (content.type === 'image/svg+xml' && hasScript(await content.text()))
      problems.push(`The drawing ${name} has script in it`);
  return [...new Set(problems)];
};
