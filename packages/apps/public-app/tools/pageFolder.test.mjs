import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { problemsOfPage } from '@homebase-id/js-lib/public';
import { notesOn, readPageFolder } from './pageFolder.mjs';

let root;
let folder;
const write = async (files) => {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
};
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'page-'));
  folder = path.join(root, 'site');
  await mkdir(folder);
});
afterEach(() => rm(root, { recursive: true }));

it('puts the css into the document, and takes the files the page uses', async () => {
  await write({
    'index.html': `\uFEFF<head><link rel="stylesheet" href="css/look.css?v=2" media="screen"><link rel=stylesheet href=print.css></head>
      <img src="./images/cow%201.JPG"><img src="images/cow 1.JPG?v=2">`,
    'css/look.css':
      'a{background:url(../images/sun.svg)} b{background:url("data:image/png;base64,AA")}',
    'print.css': '@font-face{src:url(fonts/hand.woff2)}',
    'images/cow 1.JPG': 'moo',
    'images/sun.svg': '<svg></svg>',
    'fonts/hand.woff2': 'font',
    'images/not-used.png': 'x',
    'notes.txt': 'x',
  });
  const page = await readPageFolder(folder);
  expect(page.document).toMatch(/^<head><style media="screen">/);
  expect(page.document).toContain('url("images/sun.svg")');
  expect(page.document).toContain('url("data:image/png;base64,AA")');
  expect(page.document).not.toContain('<link');
  expect(page.files.map(({ name, content }) => [name, content.type])).toEqual([
    ['images/sun.svg', 'image/svg+xml'],
    ['fonts/hand.woff2', 'font/woff2'],
    ['images/cow 1.JPG', 'image/jpeg'],
  ]);
  expect(await page.files[2].content.text()).toBe('moo');
  expect(await problemsOfPage(page)).toEqual([]);
});

it('leaves what is missing, or of another website, for the check to tell', async () => {
  await write({
    'index.html': `<link rel=stylesheet href=gone.css><link rel=stylesheet href="https://x.example/a.css"><img src="gone.jpg"><img src="/abs.jpg">`,
  });
  const page = await readPageFolder(folder);
  expect(page.files).toEqual([]);
  expect(await problemsOfPage(page)).toEqual([
    'The document links the stylesheet gone.css: put its css in a <style>',
    'The document links the stylesheet https://x.example/a.css: put its css in a <style>',
    "The document uses gone.jpg, which isn't among its files",
    "The document uses /abs.jpg, which isn't among its files",
  ]);
});

it('never reads outside the folder', async () => {
  await writeFile(path.join(root, 'secret.png'), 'secret');
  await write({ 'index.html': '<img src="../secret.png">' });
  await expect(readPageFolder(folder)).rejects.toThrow('../secret.png is outside the folder');
  await symlink(path.join(root, 'secret.png'), path.join(folder, 'link.png'));
  await write({ 'index.html': '<img src="link.png">' });
  await expect(readPageFolder(folder)).rejects.toThrow('link.png is outside the folder');
});

it('says what is no page', async () => {
  await expect(readPageFolder(folder)).rejects.toThrow('There is no index.html');
  await write({ 'index.html': '<img src="a.txt">', 'a.txt': 'x' });
  expect(await problemsOfPage(await readPageFolder(folder))).toEqual([
    'The file a.txt has no type a page can have',
  ]);
});

it('tells an empty address or a folder with the other problems', async () => {
  await write({
    'index.html':
      '<style>a{background:url()} b{background:url(images)}</style><img src="images/"><img src=" ">',
    'images/a.jpg': 'x',
  });
  const page = await readPageFolder(folder);
  expect(page.files).toEqual([]);
  expect(await problemsOfPage(page)).toEqual([
    'The document has an empty address, such as url()',
    "The document uses images, which isn't among its files",
    "The document uses images/, which isn't among its files",
  ]);
});

it('takes a picture that a link goes to, and leaves every other link', async () => {
  await writeFile(path.join(root, 'secret.png'), 'secret');
  await write({
    'index.html':
      '<a href="big.jpg">x</a><a href="menu.html">x</a><a href="../secret.png">x</a><a href="gone.jpg">x</a>',
    'big.jpg': 'x',
    'menu.html': 'x',
  });
  const page = await readPageFolder(folder);
  expect(page.files.map(({ name }) => name)).toEqual(['big.jpg']);
  expect(await problemsOfPage(page)).toEqual([]);
  expect(notesOn(page)).toHaveLength(3);
});

it('names what visitors don’t get', () => {
  const document =
    '<script>x</script><p onclick="x()"><form><input></form><a href="en/a.html"><a href="#x"><a href="/posts"><a href="big.jpg">';
  expect(notesOn({ document, files: [{ name: 'big.jpg' }] })).toEqual([
    '<script> is left out when the page is published',
    'onclick="..." is left out when the page is published',
    '<form> is left out when the page is published',
    '<input> is left out when the page is published',
    'The link to en/a.html leads nowhere: a page is one document',
  ]);
});
