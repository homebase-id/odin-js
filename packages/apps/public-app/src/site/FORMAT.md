# A site as JSON

For a page with a look of its own, in HTML, there is [FREE-PAGE.md](FREE-PAGE.md).

A site is one JSON object: pages made of general blocks, drawn by our own components. This page is all there is to know
to write one. There is no HTML, CSS, class name, script or web address of a picture anywhere in it.

Reading never fails. An unknown block is left out, an unknown setting is ignored, and a setting with a value that isn't
listed here gets its default.

## The site

```
{ "version": 1, "style": {…}, "top": [block, …], "home": "address", "pages": [{…}, …] }
```

| Setting | Value |
|---|---|
| `version` | `1` |
| `style` | see [Style](#style); optional |
| `top` | blocks drawn above every page, such as a header and a menu; optional |
| `home` | the address of the page the site opens on; default the first page |
| `pages` | one or more pages: `{ "address", "title", "blocks": [block, …] }` |

A page's `address` is 1 to 40 of a-z, 0-9 and `-`, and doesn't start with `-`. A second page with the same address is
left out. `title` is its name in the menu; default the address.

These addresses belong to Homebase itself, and a page with one is left out: `action`, `api`, `apps`, `assets`,
`authorization-code-callback`, `capi`, `card`, `cards`, `cdn`, `config`, `emoji`, `ffmpeg-wasm`, `fonts`, `healthz`,
`home-preview`, `homepage-templates`, `icons`, `linked`, `owner`, `ping`, `preview`, `pub`, `ssr`, `swagger`, `test-shutdown`.

When the site is the owner's homepage, its `home` page is at `/` and every page at `/address`. Without a page `about`,
`links`, `posts` or `connections`, that address still shows the page it had before, and a channel or a post
(`/posts/…`) always has its own page. A site without a single page that can be used is not shown: the homepage is then the
owner's old one.

Drawn around the page, and not part of it: the site's own bar with the owner's photo, name (not on a phone), sign-in
and dark mode, and the footer. Nothing can be placed over them. Since the bar already has the photo and name, a page needn't start with
them.

A block directly in `top` or in a page's `blocks` is "on a page" below; one in a container is "inside" it. On a page,
containers are parts of the page of their own, and the other blocks between two containers stand below each other with
even room between them.

### Style

`"style": { "colors": "site", "font": …, "headingFont": …, "buttons": {…} }`, all optional.

| Setting | Value |
|---|---|
| `colors` | `"site"`: the owner's own colours, light and dark. There are no others |
| `font` | `"montserrat"`, `"montserrat-alt"` (rounder), `"newsreader"` (serif), `"caveat"` (handwriting), `"archivo-black"` (heavy, for headings), `"space-mono"` (typewriter); default the site's plain sans |
| `headingFont` | `"montserrat"`, `"montserrat-alt"`, `"newsreader"`, `"caveat"`, `"archivo-black"`, `"space-mono"`; default `font` |

The `buttons` object is the look of every button: the `button` block, `follow`, and lists whose look is `"buttons"`. An
`outlined` one is an outline without a shadow, whatever this says.

| Setting | Value |
|---|---|
| `buttons.fill` | `"solid"` (default), `"glass"`, `"outline"` |
| `buttons.corners` | `"square"`, `"slight"` (default), `"rounded"`, `"pill"` |
| `buttons.shadow` | `"none"` (default), `"soft"`, `"strong"`, `"hard"` |

## Every block

`{ "kind": "…", …settings }`. A block can be repeated, moved, and put in any container.

| Setting | Value |
|---|---|
| `share` | only for a block in a `row` that isn't a small one: `"narrow"` (a third of the row, without its gaps, photos and icons), `"wide"` (two thirds), `"fit"` (as wide as what is in it); default what the others leave, shared equally. A row always fits: when the shares ask for too much, each gets less, and in a narrow container the last blocks go on in a next line |

## Rules for values

- **Text** such as `text`, `title`, `label` and `description` is plain: HTML and Markdown show as they are written.
- **Markdown**, only in the `markdown` setting of `text`: paragraphs, headings, lists, quotes, code, bold, italic,
  strikethrough and links. HTML, tables and pictures in it show as text. A web address becomes a link, and `@some.domain`
  one to that domain.
- **A link** is `https://…`, `http://…`, `mailto:…`, or `/address` of a page of this site; `/` is the home page. Any
  other link is dropped: a `button` with it is left out, and in Markdown only its words stay.
- **A picture** is a name: `"banner"` (the owner's banner) or `"photo"` (the owner's photo), or one of the wallpapers
  below. The owner may have no banner or photo: a `picture` or `photo` block is then left out, and a background becomes a gradient
  of the main colour.

| Setting | Value |
|---|---|
| `picture` | `"banner"`, `"photo"`, or a wallpaper: `"pool"`, `"ridge"`, `"summit"`, `"concrete"`, `"skatepark"`, `"bridge"`, `"palms"`, `"fern"`, `"sunset"`, `"waves"`, `"sky"`, `"clouds"`, `"aurora"`, `"borealis"`, `"dunes"`, `"sand"`, `"grass"`, `"paper"`, `"pastel"`, `"sage"`, `"ember"`, `"lagoon"`, `"dusk"`, `"noir"` |

As a background, `paper`, `pastel` and `sage` are light and get dark text; every other picture gets white text.

## Containers

A container holds other blocks in `blocks`, at most 6 containers deep, `details` included. What is deeper is left out. A
container is drawn even when none of its blocks has anything to show.

| Kind | Draws |
|---|---|
| `box` | its blocks below each other |
| `row` | its blocks beside each other, and below each other on a phone, and on a tablet when there are four or more or no small ones. A small block is as wide as what is in it, and goes on in a next line when the others need the room. A row of only small blocks (`name`, `status`, `social`, `icon`, `button`, `follow`, `menu`, a `photo` that isn't `"full"`, and `links` or `channels` as `"buttons"` without `columns`) stays beside each other and wraps |
| `grid` | its blocks in equal cells, fewer beside each other on a phone |

All three take these. None has a default unless it says so.

| Setting | Value |
|---|---|
| `background` | see below |
| `width` | `"text"` (a comfortable line of text), `"page"` (as wide as the site's bar), `"full"` (to the edges of the screen); default `"page"` on a page, and all the room there is inside a container |
| `height` | at least this high: `"small"` (a banner), `"medium"` (about half the screen), `"large"` (almost the screen), `"screen"` (what the page leaves of the screen; on a page only) |
| `place` | where the blocks are in that `height`: `"top"`, `"middle"` (default), `"bottom"` |
| `space` | the gap between the blocks, and the room around them: `"none"`, `"small"`, `"medium"` (default), `"large"`, `"huge"`. See below |
| `align` | `"start"`, `"center"`, `"end"`: in a `box` and in a row that wraps, sideways; in another `row`, across it, and sideways where its blocks are below each other, also for the boxes in it; in a `grid`, sideways for the boxes in it. A container without one lines up as the one around it, or at the start in a row that has one |
| `corners` | `"square"`, `"slight"`, `"rounded"` |
| `border` | `true` for a thin line around it |
| `shadow` | `"none"`, `"soft"`, `"strong"`, `"hard"`; a container with a shadow and no `background` gets the colour `"surface"` |
| `overlap` | `"small"`, `"half"`: moves up over the block above it, but never over the site's bar |
| `reverse` | `row` only: `true` turns the order round where the blocks are beside each other; below each other the first block stays first |
| `columns` | `grid` only: `1` to `6`; default `3` |

The room that `space` gives depends on where the container is. On a page it is above and below, and for a `"full"` wide
one with `"none"` also gone at the sides, so pictures reach the edges. When a container in `top` has no `space`, that room
is `"small"`. A container with a background, border or shadow that isn't a `"full"` wide one on a page also has it as
padding inside; any other has only the gap.

`background` is one of these, and everything in the container takes colours that read on it:

- `{ "color": … }`
- `{ "gradient": …, "direction": … }`
- `{ "picture": …, "dim": … }`

| Setting | Value |
|---|---|
| `color` | `"page"` (the page's own), `"surface"` (cards), `"soft"` (tinted), `"primary"` (the main colour), `"contrast"` (the text's colour, so dark on a light site) |
| `gradient` | from this colour to a neighbouring hue: `"page"`, `"surface"`, `"soft"`, `"primary"`, `"contrast"` |
| `direction` | `"down"` (default), `"diagonal"`, `"across"`, `"glow"` |
| `dim` | a veil over the picture: `"light"`, `"medium"` (default when the container holds blocks, else none), `"strong"`; stronger than asked where text on a wallpaper wouldn't read |
| `pattern` | drawn faintly over any of the three, or alone: `"soft-dots"`, `"halftone-camo"`, `"bold-blobs"`, `"circles"`, `"blobs"`, `"dots"`, `"waves"`, `"lines"`, `"rings"`, `"grid"`, `"checker"`, `"zigzag"`, `"confetti"`, `"contours"`, `"halftone"`, `"sparkles"` |

For a coloured band with its text in line with the rest of the page, put a `"page"` wide box in a `"full"` wide one.

## Content, written for the page

### `heading`

Left out without `text`. Use one `"title"` on a page.

| Setting | Value |
|---|---|
| `text` | plain text |
| `level` | what it means: `"title"` (the page's own), `"section"` (default), `"small"` |
| `size` | how big it is: `"small"`, `"medium"`, `"large"`, `"huge"`, `"giant"`; default `"huge"` for a title, `"large"` for a section, `"small"` for a small one |

### `text`

Left out without `markdown` or `from`, and when the owner has no such text.

| Setting | Value |
|---|---|
| `markdown` | the text |
| `from` | `"about"`: the About text of the owner's homepage settings; not used when there is a `markdown` |
| `size` | `"small"`, `"medium"` (default), `"large"` |
| `quiet` | `true` for a softer colour |

### `picture`

| Setting | Value |
|---|---|
| `picture` | a picture's name, as above |
| `description` | what is on it, for people who can't see it |
| `shape` | `"original"` (default), `"square"`, `"wide"`, `"tall"` |
| `corners` | `"square"`, `"slight"`, `"rounded"` |

### `button`

Left out without a `label` or a `link`.

| Setting | Value |
|---|---|
| `label` | its text |
| `link` | a link, as above |
| `outlined` | `true` for an outline, to go with a filled one |

### `icon`

A small picture in a circle. Left out without a known `name`.

| Setting | Value |
|---|---|
| `name` | `"book"`, `"cake"`, `"calendar"`, `"camera"`, `"check"`, `"clock"`, `"coffee"`, `"gift"`, `"globe"`, `"heart"`, `"home"`, `"mail"`, `"music"`, `"people"`, `"phone"`, `"place"`, `"question"`, `"shop"`, `"star"`, `"sun"` |

### `line`

A thin line across. No settings.

### `details`

A question that opens. It holds blocks, and counts as a container.

| Setting | Value |
|---|---|
| `title` | the question; left out without one |
| `blocks` | what opens |

### `menu`

The site's pages. Not drawn for a site of one page.

| Setting | Value |
|---|---|
| `look` | `"pills"` (default), `"text"` |

## From the profile, always up to date

A list lines up as the container it is in. These show what the owner has made public, and more to someone signed in who may see it. One with nothing to show is left
out, title included. Only `connections`, and `posts` as `"list"` or `"rows"`, then say that there is nothing, unless they
have a `title`: a page with nothing else on it would be blank.

### `name`

| Setting | Value |
|---|---|
| `level` | as for a heading: `"title"` (default), `"section"`, `"small"` (a label, not a heading) |
| `size` | `"small"`, `"medium"`, `"large"`, `"huge"`, `"giant"`; default `"large"`, or `"small"` for a small one |

### `photo`

| Setting | Value |
|---|---|
| `size` | `"small"`, `"medium"` (default), `"large"`, `"full"` (all the room there is) |
| `shape` | `"circle"` (default), `"square"`, `"rounded"` |
| `overlap` | `"half"`: moves up over the block above, such as a banner; not for `"full"` |

### `banner`, `status`, `follow`

`banner` is the banner in its own shape, `status` the owner's status line, `follow` a button to follow the owner, which
the owner doesn't see. No settings.

### `bio`

| Setting | Value |
|---|---|
| `include` | a list of `"summary"`, `"full"`; default both |

### Lists

`experience`, `social`, `links`, `posts`, `channels`, `pictures` and `connections`.

| Setting | Value |
|---|---|
| `look` | how it is drawn, see below; the first is the default |
| `title` | a section heading above the list, left out with it when there is nothing to show. Use it rather than a `heading` block |
| `columns` | `1` to `6`, fewer on a phone; only for the looks with a number of columns below |
| `limit` | at most this many, `1` to `30`; default as below. `connections` counts connections and following each, `posts` as `"rows"` counts per channel |
| `space` | the gap between them, as for a container; only for the looks with a space below |
| `include` | a list of which ones to show, see below; default all of them, unless it says so |
| `outlined` | `true` for outlined buttons, where the look is `"buttons"` |

| Kind | Look | Draws | `columns` | `limit` | `space` |
|---|---|---|---|---|---|
| `experience` | `"cards"` | each with its picture, title, text and link | 1 | all | `"small"` |
| `experience` | `"list"` | the same without the picture | | all | |
| `social` | `"icons"` | an icon for each | | all | |
| `social` | `"buttons"` | a button for each | | all | `"small"` |
| `links` | `"buttons"` | a button for each, as wide as its text; with `columns`, equally wide ones | as many as fit | all | `"small"` |
| `links` | `"list"` | a line for each | | all | |
| `posts` | `"list"` | whole posts below each other, more of them while scrolling | | all | |
| `posts` | `"rows"` | a row per channel that has posts, which scrolls sideways | | the newest 30 | |
| `posts` | `"cards"` | the newest posts as cards | 3 | 6 | `"medium"` |
| `channels` | `"cards"` | the channels that have posts, as cards | 3 | all | `"small"` |
| `channels` | `"list"` | the same to choose from, next to posts; without `include` and `limit` not drawn when there is only one | | all | |
| `channels` | `"buttons"` | a button for each | | all | `"small"` |
| `pictures` | `"rows"` | the pictures of the newest 30 posts, each in its own shape | | 12 | `"small"` |
| `pictures` | `"cards"` | the same as squares | 4 | 12 | `"small"` |
| `connections` | `"cards"` | who the owner is connected with, and who they follow | 3 | all, in pages | `"small"` |

| Kind | `include` |
|---|---|
| `links` | `"own"`, `"social"`; default the owner's `"own"` links |
| `posts` | channels, by their address |
| `channels` | channels, by their address |
| `pictures` | channels, by their address |
| `connections` | `"connections"`, `"following"`; default both |

A channel's address is the last part of its own page: `mountains` for `/posts/mountains`.

## Example

A complete site with two pages.

```json
{
  "version": 1,
  "style": {"colors": "site", "font": "montserrat", "buttons": {"fill": "solid", "corners": "pill"}},
  "top": [{"kind": "menu", "look": "text"}],
  "home": "home",
  "pages": [
    {
      "address": "home",
      "title": "Home",
      "blocks": [
        {
          "kind": "box",
          "width": "full",
          "height": "large",
          "align": "center",
          "background": {"picture": "banner", "dim": "medium"},
          "blocks": [
            {"kind": "heading", "level": "title", "text": "Fresh bread every morning"},
            {"kind": "text", "size": "large", "markdown": "Baked on stone, **every day** but Monday."},
            {"kind": "button", "label": "What we bake", "link": "/services"}
          ]
        },
        {
          "kind": "row",
          "space": "large",
          "blocks": [
            {
              "kind": "picture",
              "picture": "grass",
              "shape": "square",
              "corners": "rounded",
              "description": "Tall green grass",
              "share": "narrow"
            },
            {
              "kind": "box",
              "blocks": [
                {"kind": "heading", "text": "Find us"},
                {"kind": "text", "markdown": "Mill Lane 4. [Write to us](mailto:hello@example.com)."}
              ]
            }
          ]
        },
        {"kind": "posts", "title": "News", "look": "cards", "columns": 3, "limit": 3}
      ]
    },
    {
      "address": "services",
      "title": "Services",
      "blocks": [
        {"kind": "heading", "level": "title", "text": "What we bake"},
        {
          "kind": "details",
          "title": "Do you deliver?",
          "blocks": [{"kind": "text", "markdown": "Within 10 km, on Saturdays."}]
        }
      ]
    }
  ]
}
```
