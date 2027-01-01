# How the sites of an owner are stored and activated

For any program that saves or activates a site, such as the Homepage app. What is in a site is in [FORMAT.md](FORMAT.md)
(blocks) and [FREE-PAGE.md](FREE-PAGE.md) (a free page). The code that does all of this is `SiteManager.ts`,
`PageStore.ts` and `FreePage.ts` in js-lib, `src/public/home`.

Everything is on the Homepage Config drive: alias `toGuidId('homepage_drive')`, `ec83345af6a747d4404ef8b0f8844caa`, and
type `597241530e3ef24b28b9a75ec3a5c45c`.

## A site

One file for each, only for its owner. A free page has a file for each of its pictures and fonts as well.

| | |
|---|---|
| File type | `7310` |
| Access | the owner only, encrypted, no distribution |
| Content of the header | JSON, below |
| `previewThumbnail` | the picture in a list of sites; optional |

A list of sites needs the headers only: `name` is always there, and `kind` for a free page. Saving over a site replaces
all of it, payloads that are gone included. Look at the file first: it has to be of type `7310`, and of the same kind. A
free page never takes the place of a site of blocks, or the other way round.

**A site of blocks:** the header is `{ "name", "template", "site" }`, with the id of the template it came from, if any,
and `site` as in FORMAT.md. When that JSON is 7000 characters or more as base64, `{ "site" }` alone goes into the payload
`dflt_key` (`application/json`), and the header keeps `{ "name", "template" }`.

**A free page:** the header is `{ "name", "kind": "page" }`, and everything else is in payloads:

| Payload | Key | Content type |
|---|---|---|
| The document, UTF-8 | `page_htm` | `text/plain` |
| The list of its files | `page_files` | `application/json` |

Each picture or font is a file of its own: type `7312`, with the same access as the page, and its content in the payload
`dflt_key` with its own content type. The page and its files have the same group id, a new one for each page. The list
says which files are the page's, and what the document calls them:

```json
[{ "name": "images/cow.jpg", "fileId": "…", "type": "image/jpeg", "hash": "…" }]
```

- **`text/plain`, never `text/html`:** the same payload is in the public copy, where anyone can open it, and there it
  isn't cleaned. As html it would run whatever is in it, on the owner's own domain.
- **The list counts, not the group.** While a page is saved there are files in the group that no page lists yet.
- **`name`** is without `./` in front, and without `%20` and the like. The document may write it with those, and with `?…`
  behind it.
- **`fileId`** is written as the server gives it, with dashes.
- **`hash`** is the SHA-256 of the content, in lowercase hex.
- **A file is never changed.** Another picture with the same name is another file.
- **Content types:** `image/jpeg`, `image/png`, `image/webp`, `image/avif`, `image/gif`, `image/svg+xml`, `font/woff2`,
  `font/woff`, `font/ttf`, `font/otf`. The server sends a file as the type it was saved with.

### Before a free page is saved

Refuse it, and say why, when:

- the document is empty or over 512 KB, or there are more than 200 files, or a name has more than 200 characters;
- the document uses a file that isn't there, or loads anything from another website;
- a file isn't used in the document, or two have the same name;
- a stylesheet is still linked rather than in a `<style>`;
- a drawing can run or load anything. Read it with an xml parser if there is one, and else decode its entities, with any
  number of zeros in them (`&#0000117;`), and its css escapes; refuse one with an entity that is left, other than in a comment or CDATA. Then refuse `<script>`,
  `foreignObject`, `on…` attributes, `<!DOCTYPE`, `<!ENTITY`, `<?` other than the xml line, html, `xml:base`, an `href`
  that doesn't start with `#`, `url(` without a `#` after it, `@import` and `image-set(`, and text that isn't UTF-8.
  A file may have a `<style>` and pictures in it as `data:image/png` and the like; an svg in an address in the css may
  not.

The server cleans the document again when it is published, so this is to tell the owner in time. The one for drawings
matters more: the server doesn't look into files, and anyone can open one that is public.

### Saving a free page

1. When it takes the place of one, read that one's list, and which files of type `7312` its group has. A file in both,
   with the same `type` and `hash`, is used again. When the list can't be read, go on without it. So a file whose content is
   lost comes back only when the page is saved as a new site, and a public one when Classic is activated in between.
2. Upload the other files, a few at a time, and only then the page with its list. When a file fails, delete those that
   were uploaded and stop.
3. Save over a page with the version tag it had in step 1, so that the server refuses it when someone saved since: their
   save deleted the files that are used again here. When the server refused the page (an answer from 400 to 499), delete
   the files that were uploaded for it. Without an answer leave them: the page can still be saved, and need them.
4. Then delete for good, of the group's files in step 1, those that aren't in the new list, when they were in the former
   one or are more than a day old. One that is newer and unknown can be of another save that is underway.

### Deleting a site

Not while it is the active one: activate another first. Delete all files of type `7312` with the group id of a free page,
and then its own file, all for good. Without its page no list names them, and nothing else ever deletes them.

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
- **No settings and settings that can't be read are two things.** Both stop, before anything is uploaded: without them
  nothing can be active, and saving over what can't be read would lose it. When the Theme attribute is there and its
  content doesn't open, that is "can't be read".

Visitors get what is in the settings, so a site that is changed changes nothing for them until it is activated again.

### Activating a site, or none

The same steps for a free page, a site of blocks and none ("Classic"):

1. Read the site and the settings. Stop when any of it can't be read, when there are no settings, when a free page has a
   problem from the list above, or when a site of blocks has no pages: that one would take the homepage down.
2. For a free page, upload the **public copy**: first its files, and then the page with a list of those, always as new
   files. The page is type `7311` and a file is type `7313`. They have the same payloads and group id as the saved ones,
   no content in the header, no distribution, can be read by anyone (`anonymous`) and are **not encrypted**. When the
   page that is public now has the same group id, a file in its list with the same `type` and `hash` is used again, if it
   is still there. It was checked when it became public, and isn't read or checked again. When what is public
   can't be read, go on and upload every file.
3. Save the settings with `site` and `siteId`, or without them for none. This one save switches: the server then makes
   the page and sends it at `/`.
4. When step 3 failed and the server didn't refuse it (an answer from 400 to 499), the save can still arrive, and name a
   copy that step 5 deletes. So read the settings and save them once more **as they are**, with the version tag they have
   now: the server refuses a save that comes with an older one. When this save fails too, stop, and delete nothing.
5. Tidy up, as below, **also when step 2 or 3 failed**. It returns the settings as they are now.
6. When step 2 or 3 failed, look at those settings. If they say what step 3 should have saved, only the answer was lost,
   and all is well. If not, report the error.

When it stops in step 4 or 5, or step 2 or 3 failed without the server refusing it, tell the owner that the homepage may
have changed, that a page it had before or a copy of the new one may still be open to anyone, and to try again. An upload
that arrives later is such a copy: the next time anything is activated deletes it.

### Tidying up

Again and again, until there is nothing to do, and at most ten times:

1. List all files of type `7311` and `7313`, also when there is more than one answer holds. **Then** read the settings,
   and then the list of files of the page they name. In that order, one that is named meanwhile is never taken for a
   former one. When any of it can't be read, start again.
2. Delete every one of them but the page the settings name and the files in its list. For good (hard delete), not only as
   deleted. When one can't be deleted, go on with the others: someone else may just have done it.
3. When that page or one of its files is gone, someone else who activated a site at the same moment has deleted it. Do
   steps 1 to 3 above again for the site in `siteId`, and go on whatever comes of it.
4. When the page itself is missing for the fourth time, so after three tries to make it again, or when there is no
   `siteId`, save the settings without `site` and `siteId` instead (step 3 above), and tell the owner to try again: so
   the homepage always works. This is the only time it is cleared. When the page is there and only a file is missing,
   leave it up and report the error.

**What can't be read isn't gone.** A page or list that fails to be read, and a list that is damaged, are never a reason to
delete a file or to clear the settings.

In 3 and 4, change the settings only if they still name the copy that is gone.

Never delete a copy outside of this: until the settings name another one, visitors need it.

### Afterwards

For a free page, ask for `/` without signing in: a server that sends the page has a `Content-Security-Policy` header with
`sandbox` and `default-src 'none'`. Without it visitors see the homepage without a site of the owner's own. The server
doesn't know free pages yet, or could not publish this one.
