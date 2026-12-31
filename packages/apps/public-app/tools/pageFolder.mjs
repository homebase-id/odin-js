import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { addressesIn, mapCssAddresses, readTags } from '@homebase-id/js-lib/public';

const TYPES = {
  avif: 'image/avif',
  gif: 'image/gif',
  ico: 'image/x-icon',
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
const isLocal = (address) => !/^([a-z][a-z\d+.-]*:|\/|#)/i.test(address);

/** A file of the folder by the address a page calls it, or undefined; never one outside the folder */
const readFrom = async (folder, address) => {
  const names = [address, decode(address)].flatMap((name) => [name, name.replace(/\?.*$/, '')]);
  for (const name of names) {
    const file = await realpath(path.resolve(folder, name)).catch(() => undefined);
    if (!file) continue;
    if (!file.startsWith(folder + path.sep)) throw new Error(`${address} is outside the folder`);
    return { file, bytes: await readFile(file) };
  }
};
const decode = (address) => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};
const text = (bytes) => bytes.toString('utf8').replace(/^﻿/, '');

/** The document with its linked stylesheets in it */
const withStyles = async (folder, html) => {
  let document = html;
  for (const { name, attributes, start, end } of readTags(html).reverse()) {
    const { rel = '', href = '', media } = attributes;
    if (name !== 'link' || !/(^|\s)stylesheet(\s|$)/i.test(rel) || !isLocal(href.trim())) continue;
    const found = await readFrom(folder, href.trim());
    if (!found) continue;
    // A stylesheet names its files from its own folder, the document from its own
    const from = path.posix.dirname(decode(href.trim()));
    const css = mapCssAddresses(text(found.bytes), (address) =>
      isLocal(address.trim()) ? path.posix.join(from, address.trim()) : address
    );
    const style = media ? `<style media="${media.replaceAll('"', '&quot;')}">` : '<style>';
    document = `${document.slice(0, start)}${style}\n${css.replace(/<\/style/gi, '<\\/style')}</style>${document.slice(end)}`;
  }
  return document;
};

/** A free page from a folder with an index.html: the css goes into the document, and the files are the ones it uses */
export const readPageFolder = async (path_) => {
  const folder = await realpath(path_).catch(() => undefined);
  const index = folder && (await readFile(path.join(folder, 'index.html')).catch(() => undefined));
  if (!index) throw new Error(`There is no index.html in ${path_}`);

  const document = await withStyles(folder, text(index));
  const files = [];
  for (const address of addressesIn(document).filter(isLocal)) {
    const found = await readFrom(folder, address);
    // What isn't there is told with every other problem of the page
    if (!found) continue;
    const type = TYPES[path.extname(found.file).slice(1).toLowerCase()];
    if (!type) throw new Error(`${address} is no picture or font that a page can have`);
    const name = address.replace(/^\.\//, '');
    if (!files.some((file) => file.name === name))
      files.push({ name, content: new Blob([found.bytes], { type }) });
  }
  return { document, files };
};

const LEFT_OUT =
  /^(script|iframe|frame|object|embed|applet|form|input|button|select|textarea|video|audio|canvas|base|template)$/;

/** What is in the document that visitors don't get, for whoever made it. The server decides; this names the usual. */
export const notesOn = (document) => {
  const notes = readTags(document).flatMap(({ name, attributes }) => [
    ...(LEFT_OUT.test(name) ? [`<${name}> is left out when the page is published`] : []),
    ...Object.keys(attributes)
      .filter((key) => /^on[a-z]/.test(key))
      .map((key) => `${key}="..." is left out when the page is published`),
    ...(name === 'a' && attributes.href && isLocal(attributes.href)
      ? [`The link to ${attributes.href} leads nowhere: a page is one document`]
      : []),
  ]);
  return [...new Set(notes)];
};
