# A free page

A free page is the other kind of site: one HTML document with a look of its own, instead of the blocks of
[FORMAT.md](FORMAT.md). It is the owner's homepage, at `/`, and all there is on the screen: no Homebase bar above it and
no footer below. This page is all there is to know to write one.

How it is stored and becomes the homepage is in [SITES-STORED.md](SITES-STORED.md).

Nothing in it can run or follow a visitor. The server cleans the document when it is published and sends it with a rule
that allows no script and no other website. So write it with that in mind: what isn't allowed here is left out, and the
rest is shown.

## What it is made of

A folder with an `index.html`, and its pictures and fonts. The tool in the [README](../../README.md) puts it on an
identity.

- **One document.** No second page, and no other language in a file of its own: a link to `en/index.html` leads nowhere.
- **CSS** in a `<style>`, in `style="…"`, or in a stylesheet next to it (`<link rel="stylesheet" href="style.css">`),
  which the tool puts into the document. No `@import`.
- **Files of its own only**, by their name in the folder: `images/cow.jpg`. Write it exactly so everywhere, capitals too.
  Pictures (`jpg`, `png`, `webp`, `avif`, `gif`, `svg`) and fonts (`woff2`, `woff`, `ttf`, `otf`).

| Limit | |
|---|---|
| The document, with its css | 512 KB |
| Files | 200 |
| The name of a file, with its folders | 200 characters |

Every file has to be used in the document, and every file the document uses has to be there. There is no limit on the
size of a file, but visitors load them all: keep a photo under 300 KB, and all of them together under 2 MB.

## What it can have

- **Text and structure:** headings, paragraphs, lists, tables, `figure`, `blockquote`, `details` and `summary`,
  `header`, `nav`, `main`, `section`, `article`, `aside`, `footer`, `address`, `time` and the like, with `class`, `id`,
  `lang`, `role`, `aria-…`, `title` and `hidden`.
- **Pictures:** `img` with `srcset` and `sizes`, `picture` with `source`, `loading="lazy"`. Give each its `width`,
  `height` and `alt`.
- **Drawings:** `svg` written into the document, with gradients, masks, patterns and filters, and `image` for one of the
  page's files. A small one may also be in the css as `url("data:image/svg+xml,…")`.
- **CSS:** all of the usual, with `@media`, `@container`, `@supports`, `@layer`, `@font-face` and `@keyframes`. Movement
  is made with css; turn it off for `prefers-reduced-motion`.
- **Links** to other websites, `mailto:`, `tel:`, a part of the page (`#prices`), and the owner's other pages, such as
  `/posts`, `/about`, `/links` and `/connections`. Add `target="_blank"` for one that should open in a tab of its own.
- **Links to its own pictures,** such as a small one that opens the big one: `<a href="images/big.jpg">`. The picture
  then counts as one of the page's files. In the test view such a link only says what it opens; it works once the page is
  published.
- **In the head:** `title`, `viewport`, and `meta` for `description`, `robots`, `theme-color` and `og:…`. The `og:image`
  is one of the page's files.

## What it can't have

- **Script,** in any form: `<script>`, `onclick="…"`, or `javascript:` links.
- **Another website's files:** pictures, fonts, stylesheets, maps, videos or counters. Use a font file of your own, and
  link to a map.
- **Forms:** no `form`, `input`, `button`, `select` or `textarea`. Use a `mailto:` or `tel:` link.
- **Frames, video and sound:** no `iframe`, `object`, `embed`, `video`, `audio` or `canvas`.
- **Pictures as data in the html:** `<img src="data:…">` isn't shown. Put them in files.
- **Drawings that name anything outside themselves.** An svg file, or one written into the css, has no `<script>`, no
  `foreignObject`, no DOCTYPE and no address but `#parts` of itself; one in the css has no `<style>` either. Programs
  such as Illustrator write a DOCTYPE: take that line out.
- **A part of a drawing in another file:** `url(shapes.svg#blur)` and `<use href="icons.svg#cow">` show nothing. Write
  the filter, mask or symbol into the document, and name it `#blur`.

These tags are left out with what is in them: `script`, `template`, `iframe`, `frame`, `frameset`, `noframes`, `object`,
`embed`, `applet`, `noembed`, `xmp`, `plaintext`, `listing`, `textarea`, `select`, `datalist`, `dialog`, `canvas`,
`video`, `audio`, `map`, `math`, `base`, `foreignObject`, `animate`, `animateMotion`, `animateTransform`, `set`.

Of these only the tag is left out, and what is in it stays: `form`, `fieldset`, `legend`, `label`, `button`, `input`,
`output`, `progress`, `meter`, `noscript`, `center`, `font`, `big`, `marquee`.

## Phone first

Most visitors come on a phone. Write the css for a screen of 390 pixels, and widen it with `@media (min-width: …)`.

- `<meta name="viewport" content="width=device-width, initial-scale=1">` has to be there.
- Nothing is wider than the screen, and text is at least 16 pixels.
- A link that is tapped is at least 44 pixels high, and everything works without hovering.

## Example

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <title>The bakery on Mill Lane</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Bread from a stone oven, every morning but Monday.">
  <style>
    @font-face { font-family: Hand; src: url(fonts/hand.woff2); }
    body { margin: 0; font: 1.1rem/1.6 system-ui, sans-serif; color: #2b211b; background: #f6efe2 url(images/paper.png); }
    h1 { font: 2.6rem/1.1 Hand, cursive; }
    main { padding: 1.5rem; max-width: 40rem; margin: auto; }
    img { display: block; width: 100%; height: auto; }
  </style>
</head>
<body>
  <img src="images/oven.jpg" width="1600" height="900" alt="Loaves in front of the open oven">
  <main>
    <h1>Bread every morning</h1>
    <p>From seven until it is gone. Order for Saturday at <a href="mailto:hello@example.com">hello@example.com</a>.</p>
    <p><a href="/posts">What we baked this week</a></p>
  </main>
</body>
</html>
```
