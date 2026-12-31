# How the sites of an owner are stored and activated

For any program that saves or activates a site, such as the Homepage app. What is in a site is in [FORMAT.md](FORMAT.md)
(blocks) and [FREE-PAGE.md](FREE-PAGE.md) (a free page). The code that does all of this is `SiteManager.ts` and
`FreePage.ts` in js-lib, `src/public/home`.

Everything is on the Homepage Config drive: alias `toGuidId('homepage_drive')`, `ec83345af6a747d4404ef8b0f8844caa`, and
type `597241530e3ef24b28b9a75ec3a5c45c`.

## A site

One file for each, only for its owner.

| | |
|---|---|
| File type | `7310` |
| Access | the owner only, encrypted, no distribution |
| Content of the header | JSON, below |
| `previewThumbnail` | the picture in a list of sites; optional |

A list of sites needs the headers only: `name` and `kind` are always there. Saving over a site replaces all of it,
payloads that are gone included.

**A site of blocks:** the header is `{ "name", "template", "site" }`, with the id of the template it came from, if any,
and `site` as in FORMAT.md. When that JSON is 7000 characters or more as base64, `{ "site" }` alone goes into the payload
`dflt_key` (`application/json`), and the header keeps `{ "name", "template" }`.

**A free page:** the header is `{ "name", "kind": "page" }`, and everything else is in payloads:

| Payload | Key | Content type | `descriptorContent` |
|---|---|---|---|
| The document, UTF-8 | `page_htm` | `text/plain` | none |
| Each file | `file_001`, `file_002`, … | its own | its name in the document, such as `images/cow.jpg` |

- **`text/plain`, never `text/html`:** the same payload is in the public copy, where anyone can open it, and there it
  isn't cleaned. As html it would run whatever is in it, on the owner's own domain.
- **The name of a file** is without `./` in front, and without `%20` and the like. The document may write it with those,
  and with `?…` behind it.
- **Content types:** `image/jpeg`, `image/png`, `image/webp`, `image/avif`, `image/gif`, `image/svg+xml`, `font/woff2`,
  `font/woff`, `font/ttf`, `font/otf`. The server sends a file as the type it was saved with.

### Before a free page is saved

Refuse it, and say why, when:

- the document is empty or over 512 KB, or there are more than 24 files;
- the document uses a file that isn't there, or loads anything from another website;
- a file isn't used in the document, or two have the same name;
- a stylesheet is still linked rather than in a `<style>`;
- a drawing can run or load anything. Look for that in the svg with its entities and css escapes decoded: `<script>`,
  `foreignObject`, `on…` attributes, `<!DOCTYPE`, `<!ENTITY`, `<?` other than the xml line, html, `xml:base`, an `href`
  that doesn't start with `#`, `url(` without a `#` after it, `@import` and `image-set(`, and text that isn't UTF-8.
  A file may have a `<style>` and pictures in it as `data:image/png` and the like; an svg in an address in the css may
  not.

The server cleans the document again when it is published, so this is to tell the owner in time. The one for drawings
matters more: the server doesn't look into files, and anyone can open one that is public.

## The active site

The settings of the homepage are the Theme attribute: a file of type `77` with the tag `toGuidId('theme_attribute')`,
readable by anyone. Two fields of its `data` say which site is active:

| | A site of blocks | A free page | None ("Classic") |
|---|---|---|---|
| `site` | a copy of the site | `{ "kind": "page", "fileId": "<the public copy>" }` | not there |
| `siteId` | the site's file | the site's file | not there |

- **Every other field stays as it is.** Above all `themeId`: when it is missing or `"0"` the homepage is off, and no
  visitor sees any site. Change it only when the owner turns the homepage on or off.
- Keep the file's own access, tags, thumbnail and other payloads (`headr_key`, `fvcn_key`), and send its version tag. When
  it changed meanwhile, read it again and make the change again on what it is now.
- Large settings go into the payload `dflt_key`, by the same limit as a site, and out of it again when they are small.
- When the settings can't be read, stop: saving would lose them.

Visitors get what is in the settings, so a site that is changed changes nothing for them until it is activated again.

### Activating a free page

1. Read the site, document and all files. Check it as before saving; stop when anything can't be read.
2. Upload the **public copy**, always as a new file: type `7311`, readable by anyone (`anonymous`), **not encrypted**, no
   distribution, the same payloads with the same keys, types and `descriptorContent`, and no content in the header.
3. Save the settings with `site` and `siteId`. This one save switches. The server then makes the page and sends it at `/`.
4. Delete the former public copies.

Never delete a copy before step 3: until then visitors need it.

**When step 2 fails,** nothing has changed. **When step 3 fails,** read the settings again:

- they name the new copy: they were saved after all. Go on with step 4;
- they name something else: delete the new copy, and report the error;
- they can't be read: leave the copy, since visitors may need it, and report the error. The next step 4 deletes it.

**When step 4 fails,** the new page is active, and a former one can still be opened by its address: tell the owner to try
again.

### Which former copies to delete

All files of type `7311` but the one the settings name, and not those with a later `created` than that one: they belong to
someone who is activating right now. Delete them for good (hard delete), not only as deleted.

### Activating a site of blocks, or none

Save the settings, and then delete **every** file of type `7311`. A site of blocks without a single page is refused: it
would take the homepage down.

### Afterwards

For a free page, ask for `/` without signing in: a server that sends the page has a `Content-Security-Policy` header with
`sandbox` and `default-src 'none'`. Without it visitors see the homepage without a site of the owner's own. The server
doesn't know free pages yet, or could not publish this one.
