import {
  findPageFile,
  type FreePage,
  type FreePageFile,
  mapCssAddresses,
  readSrcset,
} from '@homebase-id/js-lib/public';

// Nothing outside the document, whatever the cleaning below misses
const POLICY =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
// As the server does: these go with what is in them
const REMOVED =
  'script, template, iframe, frame, frameset, object, embed, applet, base, link, meta[http-equiv], textarea, select, datalist, dialog, canvas, video, audio, map, math, foreignObject, animate, animateMotion, animateTransform, set';
// and of these the content stays
const UNWRAPPED = 'form, fieldset, legend, label, button, input, output, progress, meter, noscript';
const LINK = /^(https?:|mailto:|tel:|\/|#|[^:]*$)/i;
// What takes one address; every other attribute with an address in it is css or a link
const ADDRESSES =
  /^(src|poster|background|data|action|formaction|ping|manifest|cite|longdesc|codebase|archive|classid|lowsrc|dynsrc|imagesrcset|srcdoc)$/;

const toData = (file: FreePageFile) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file.content);
  });

// The css with its letters as letters: an address can hide behind u\\72l(
const withLetters = (css: string) =>
  css
    .replace(/\\([\da-f]{1,6})(\r\n|\s)?/gi, (all, hex) => {
      const letter = String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
      return /[a-z]/i.test(letter) ? letter : all;
    })
    .replace(/\\([g-z])/gi, '$1');

/**
 * A free page as one document that loads nothing: its files are in it as data. For its owner to look at, in a frame
 * without script; what visitors get is made by the server.
 */
export const makeTestDocument = async ({ document: html, files }: FreePage): Promise<string> => {
  const inData = await Promise.all(
    files.map(async (file) => ({ name: file.name, data: await toData(file) }))
  );
  const dataOf = (address: string) =>
    /^data:(image|font)\//i.test(address.trim())
      ? address.trim()
      : findPageFile(inData, address)?.data;
  // What an import names is never in the document
  const cleanCss = (css: string) =>
    mapCssAddresses(withLetters(css).replace(/@import[^;]*(;|$)/gi, ''), (address) =>
      address.trim().startsWith('#') ? address.trim() : (dataOf(address) ?? 'data:,')
    );

  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll(REMOVED).forEach((element) => element.remove());
  page.querySelectorAll(UNWRAPPED).forEach((element) => element.replaceWith(...element.childNodes));
  page.querySelectorAll('style').forEach((style) => {
    style.textContent = cleanCss(style.textContent ?? '');
  });
  page.querySelectorAll('*').forEach((element) => {
    const isLink = element.localName === 'a';
    const isSvg = element.namespaceURI?.endsWith('/svg');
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
