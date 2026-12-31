import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  addressesIn,
  fileNamesOf,
  findPageFile,
  isOutside,
  isStylesheet,
  LEFT_OUT,
  linksIn,
  mapCssAddresses,
  PAGE_FILE_TYPES,
  readTags,
} from '@homebase-id/js-lib/public';

const isLocal = (address) => !isOutside(address) && !/^[/#]/.test(address);

/** The file of the folder that a page means with an address, or undefined; never one outside the folder */
const readFrom = async (folder, address) => {
  for (const name of fileNamesOf(address)) {
    const file = await realpath(path.resolve(folder, name)).catch(() => undefined);
    if (!file || !(await stat(file)).isFile()) continue;
    if (!file.startsWith(folder + path.sep)) throw new Error(`${address} is outside the folder`);
    return { name, file, bytes: await readFile(file) };
  }
};
const text = (bytes) => bytes.toString('utf8').replace(/^\uFEFF/, '');

/** The document with its linked stylesheets in it */
const withStyles = async (folder, html) => {
  let document = html;
  for (const { attributes, start, end } of readTags(html).filter(isStylesheet).reverse()) {
    const { href = '', media } = attributes;
    const found = isLocal(href.trim()) && (await readFrom(folder, href));
    if (!found) continue;
    // A stylesheet names its files from its own folder, the document from its own
    const from = path.posix.dirname(found.name);
    const css = mapCssAddresses(text(found.bytes), (address) =>
      isLocal(address.trim()) ? path.posix.join(from, address.trim()) : address
    );
    const style = media ? `<style media="${media.replaceAll('"', '&quot;')}">` : '<style>';
    document = `${document.slice(0, start)}${style}\n${css.replace(/<\/style/gi, '<\\/style')}</style>${document.slice(end)}`;
  }
  return document;
};

/** A free page from a folder with an index.html: the css goes into the document, and the files are the ones it uses */
export const readPageFolder = async (where) => {
  const folder = await realpath(where).catch(() => undefined);
  const index = folder && (await readFile(path.join(folder, 'index.html')).catch(() => undefined));
  if (!index) throw new Error(`There is no index.html in ${where}`);

  const document = await withStyles(folder, text(index));
  const files = [];
  const addresses = addressesIn(document).filter(isLocal);
  // A link can go to anything: only one to a picture of the folder needs it on the page
  const links = linksIn(document).filter((link) => isLocal(link) && !addresses.includes(link));
  for (const address of [...addresses, ...links]) {
    const isLink = links.includes(address);
    const found = await readFrom(folder, address).catch((error) => {
      if (!isLink) throw error;
    });
    // What isn't there is told with every other problem of the page
    if (!found) continue;
    const { name, file, bytes } = found;
    const type = PAGE_FILE_TYPES[path.extname(file).slice(1).toLowerCase()];
    if (isLink && !type) continue;
    if (!files.some((known) => known.name === name))
      files.push({ name, content: new Blob([bytes], { type }) });
  }
  return { document, files };
};

const leftOut = new Set(
  Object.values(LEFT_OUT)
    .flat()
    .map((name) => name.toLowerCase())
);

/** What is in the document that visitors don't get, for whoever made it. The server decides; this names the usual. */
export const notesOn = ({ document, files }) => {
  const notes = readTags(document).flatMap(({ name, attributes }) => [
    ...(leftOut.has(name) ? [`<${name}> is left out when the page is published`] : []),
    ...Object.keys(attributes)
      .filter((key) => /^on[a-z]/.test(key))
      .map((key) => `${key}="..." is left out when the page is published`),
    ...(name === 'a' &&
    attributes.href &&
    isLocal(attributes.href) &&
    !findPageFile(files, attributes.href)
      ? [`The link to ${attributes.href} leads nowhere: a page is one document`]
      : []),
  ]);
  return [...new Set(notes)];
};
