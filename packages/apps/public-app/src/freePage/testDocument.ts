import { t } from '@homebase-id/common-app';
import {
  cleanDataAddress,
  findPageFile,
  type FreePage,
  type FreePageFile,
  isOutside,
  LEFT_OUT,
  mapCssAddresses,
  problemOfPageFile,
  readSrcset,
} from '@homebase-id/js-lib/public';

// Nothing outside the document, whatever the cleaning below misses
const POLICY =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
const setOf = (names: string[]) => new Set(names.map((name) => name.toLowerCase()));
const WITH_CONTENT = setOf([...LEFT_OUT.withContent, 'link']);
const TAGS_ONLY = setOf(LEFT_OUT.tagsOnly);
const LINK = /^(https?:|mailto:|tel:|\/|#|[^:]*$)/i;
// What takes one address; every other attribute with an address in it is css or a link
const ADDRESSES =
  /^(src|poster|background|data|action|formaction|ping|manifest|cite|longdesc|codebase|archive|classid|lowsrc|dynsrc|imagesrcset|srcdoc|base)$/;

const toData = (file: FreePageFile) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file.content);
  });

/**
 * A free page as one document that loads nothing: its files are in it as data. For its owner to look at, in a frame
 * without script; what visitors get is made by the server.
 */
export const makeTestDocument = async ({ document, files }: FreePage): Promise<string> => {
  // Firefox opens an svg that is named with a part as a document of its own, past the policy: no address here has one,
  // and no drawing that could load anything is in the document at all
  const inData = await Promise.all(
    files.map(async (file) => ({
      name: file.name,
      data: (await problemOfPageFile(file)) ? undefined : await toData(file),
    }))
  );
  const own = new Set(inData.map(({ data }) => data));
  const dataOf = (address: string) => {
    if (own.has(address)) return address;
    return /^\s*data:/i.test(address)
      ? cleanDataAddress(address)
      : findPageFile(inData, address)?.data;
  };

  // Broken html can read differently once it is written again: only what stays the same is clean
  const isFile = (address: string) => !isOutside(address) && !!findPageFile(files, address);
  let made = clean(document, dataOf, isFile);
  for (let round = 0; round < 3; round++) {
    const again = clean(made, dataOf, isFile);
    if (again === made) return made;
    made = again;
  }
  throw new Error('The document is too broken to show');
};

const clean = (
  html: string,
  dataOf: (address: string) => string | undefined,
  isFile: (address: string) => boolean
): string => {
  const cleanCss = (css: string) =>
    mapCssAddresses(css, (address) =>
      address.trim().startsWith('#') ? address.trim() : (dataOf(address) ?? 'data:,')
    );

  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('*').forEach((element) => {
    const name = element.localName.toLowerCase();
    if (WITH_CONTENT.has(name) || (name === 'meta' && element.hasAttribute('http-equiv')))
      element.remove();
    else if (TAGS_ONLY.has(name)) element.replaceWith(...element.childNodes);
  });
  page.querySelectorAll('style').forEach((style) => {
    style.textContent = cleanCss(style.textContent ?? '');
  });
  page.querySelectorAll('*').forEach((element) => {
    const isLink = element.localName === 'a';
    const isSvg = element.namespaceURI?.endsWith('/svg');
    const link = element.getAttribute('href') ?? element.getAttribute('xlink:href');
    // A browser opens no data from a link
    if (isLink && link && isFile(link)) {
      element.removeAttribute('href');
      element.removeAttribute('xlink:href');
      element.setAttribute('title', t('Opens {0} when the page is published', link));
    }
    for (const { name, value } of [...element.attributes]) {
      const local = name.toLowerCase().replace(/^.*:/, '');
      let kept: string | undefined = value;
      if (local.startsWith('on')) kept = undefined;
      else if (local === 'srcset')
        kept = readSrcset(value)
          .flatMap(({ address, size }) => dataOf(address)?.concat(' ', size) ?? [])
          .join(', ');
      else if (local === 'href' && !isLink)
        kept = value.trim().startsWith('#') ? value.trim() : dataOf(value);
      else if (local === 'href') kept = LINK.test(value.trim()) ? value : undefined;
      else if (ADDRESSES.test(local)) kept = dataOf(value);
      else if (local === 'style' || (isSvg && /[\\(]/.test(value))) kept = cleanCss(value);
      if (kept === undefined) element.removeAttribute(name);
      else if (kept !== value) element.setAttribute(name, kept);
    }
    // In the frame there is only this page
    if (isLink && !element.getAttribute('href')?.trim().startsWith('#')) {
      element.setAttribute('target', '_blank');
      element.setAttribute('rel', 'noopener noreferrer');
    }
  });

  const policy = page.createElement('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', POLICY);
  page.head.prepend(policy);
  return `<!DOCTYPE html>${page.documentElement.outerHTML}`;
};
