# Public App

Base React setup built with Typescript and styled with Tailwind CSS

## Getting started:

### Peer dependency: js-lib & ui-lib

#### Local:

### Install deps:

The dependencies are all packages in the same repo, so from the repo root run the following to have the dependencies ready for dev:
`npm run install && npn run build`

### `npm run start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

## A page of your own as the homepage

`tools/homepage.mjs` puts a page you made on an identity: a folder with an `index.html`, its css and its pictures. It
also lists the sites an identity has, and changes which one is the homepage. What a page can and can't have is in
[FREE-PAGE.md](src/site/FREE-PAGE.md).

Build js-lib once, from the repo root: `npm run build -w ./packages/libs/js-lib`. It needs Node 22 or newer. Then:

```bash
node packages/apps/public-app/tools/homepage.mjs frodo.dotyou.cloud save ./my-page --name "My page"
```

```
The owner's password:
Saved "My page" with 3 files. Its id is 06ca2c1a-7046-1700-f0fb-b16e86f516ba
Test it, signed in as the owner: https://frodo.dotyou.cloud/home-preview?own=06ca2c1a-7046-1700-f0fb-b16e86f516ba
```

Only the owner can see it there. Look at it first, on a phone too. Then `activate <id>` in the place of `save …` makes it
the homepage, and says whether visitors really get it. `list` shows all sites, and `classic` goes back to the homepage
without one. To save it again after a change, add `--replace <id>`: visitors still
see the former version until it is activated again.

Without someone to ask for the password, set it in `HOMEBASE_PASSWORD`. It is not an argument, so that it doesn't end up
in the shell's history. When something is wrong with the page, the tool says what, before it signs in or sends anything.
