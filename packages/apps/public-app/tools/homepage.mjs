#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { ApiType, BaseDotYouClient } from '@homebase-id/js-lib/core';
import { prepareAuthPassword } from '@homebase-id/js-lib/auth';
import { base64ToUint8Array } from '@homebase-id/js-lib/helpers';
import {
  activateClassic,
  activateSite,
  getHomepageSettings,
  getOwnSites,
  problemsOfPage,
  publicPageOf,
  saveOwnSite,
} from '@homebase-id/js-lib/public';
import { notesOn, readPageFolder } from './pageFolder.mjs';

const USAGE = `Puts a page you made on your Homebase homepage. See packages/apps/public-app/README.md.

  node homepage.mjs <identity> save <folder> --name <name> [--replace <id>]
  node homepage.mjs <identity> list
  node homepage.mjs <identity> activate <id>
  node homepage.mjs <identity> classic

save      saves the folder's index.html, with its css and pictures, as a private site, and prints
          the address to test it at. --replace puts it in the place of a site you saved before.
list      your sites, with the active one marked
activate  makes a saved site the homepage
classic   goes back to the homepage without a site of your own; your sites stay

The owner's password is asked for, or read from HOMEBASE_PASSWORD.`;

const say = (line) => process.stdout.write(`${line}\n`);
// js-lib logs whole requests when one fails, with the session in them
for (const method of ['debug', 'error', 'info', 'log', 'warn']) console[method] = () => undefined;

const askPassword = async () => {
  if (process.env.HOMEBASE_PASSWORD) return process.env.HOMEBASE_PASSWORD;
  const { stdin, stderr } = process;
  if (!stdin.isTTY) throw new Error('Set HOMEBASE_PASSWORD: there is no one here to ask');
  stderr.write("The owner's password: ");
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const line = createInterface({ input: stdin, output: silent, terminal: true });
  try {
    return await new Promise((resolve, reject) => {
      line.once('close', () => reject(new Error('Without a password')));
      line.question('').then(resolve, reject);
    });
  } finally {
    line.close();
    stderr.write('\n');
  }
};

const signIn = async (hostIdentity, password) => {
  const options = { api: ApiType.Owner, hostIdentity };
  const http = new BaseDotYouClient(options).createAxiosClient({ overrideEncryption: true });
  const { data: nonce } = await http.get('/auth/owner/nonce');
  const response = await http
    .post('/auth/owner', await prepareAuthPassword(password, nonce))
    .catch((error) => {
      throw [401, 403].includes(error.response?.status)
        ? new Error('The password is wrong')
        : error;
    });
  const cookies = response.headers['set-cookie'] ?? [];
  return new BaseDotYouClient({
    ...options,
    sharedSecret: base64ToUint8Array(response.data.sharedSecret),
    headers: { Cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; ') },
  });
};
const signOut = (client) =>
  client.createAxiosClient({ overrideEncryption: true }).get('/auth/owner/logout');

const isOff = (settings) => !settings?.themeId || `${settings.themeId}` === '0';

/** Whether a visitor gets the page: only the server's own answer has its rule in it */
const isPageShown = async (root) => {
  const answer = await fetch(`${root}/`, { headers: { accept: 'text/html' } }).catch(
    () => undefined
  );
  return /sandbox.*default-src 'none'/.test(answer?.headers.get('content-security-policy') ?? '');
};

const activate = async (client, id) => {
  await activateSite(client, id);
  const settings = await getHomepageSettings(client);
  if (settings?.siteId !== id)
    throw new Error('Another site was activated at the same moment, and is the active one now');
  const root = client.getRoot();
  if (isOff(settings))
    say('It is active, but the homepage is off: visitors see it when you turn that on again');
  else if (!publicPageOf(settings.site) || (await isPageShown(root)))
    say(`It is the homepage now: ${root}/`);
  else {
    say(`It is active, but ${root}/ does not show it. Visitors see the homepage without a site of`);
    say('your own. The server may not know free pages yet, or could not publish this one.');
    process.exitCode = 1;
  }
};

const COMMANDS = {
  save: async (client, page, { name, replace }) => {
    const { fileId } = await saveOwnSite(
      client,
      { name, kind: 'page', ...page },
      { fileId: replace }
    );
    say(`Saved "${name}" with ${page.files.length} files. Its id is ${fileId}`);
    say(`Test it, signed in as the owner: ${client.getRoot()}/home-preview?own=${fileId}`);
  },
  list: async (client) => {
    const [sites, settings] = await Promise.all([getOwnSites(client), getHomepageSettings(client)]);
    if (!sites.length) say('No sites');
    for (const { fileId, fileMetadata } of sites) {
      const { name, kind } = fileMetadata.appData.content;
      const saved = new Date(fileMetadata.updated).toISOString().slice(0, 16).replace('T', ' ');
      const mark = settings?.site && settings.siteId === fileId ? '  (active)' : '';
      say(`${fileId}  ${saved}  ${kind === 'page' ? 'page  ' : 'blocks'}  ${name}${mark}`);
    }
    if (isOff(settings)) say('The homepage is switched off');
  },
  activate,
  classic: async (client) => {
    await activateClassic(client);
    say('The homepage is the one without a site of your own again');
  },
};

const readArguments = () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      replace: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [identity, command, argument, ...more] = positionals;
  const needsArgument = command === 'save' || command === 'activate';
  const isRight =
    /^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(identity ?? '') &&
    Object.hasOwn(COMMANDS, command ?? '') &&
    !!argument === needsArgument &&
    !more.length &&
    (command === 'save' ? !!values.name?.trim() : !values.name && !values.replace);
  return { ...values, identity, command, argument, isRight };
};

const run = async () => {
  const { help, isRight, identity, command, argument, ...options } = readArguments();
  if (help || !isRight) {
    say(USAGE);
    if (!help) process.exitCode = 2;
    return;
  }

  // Before the password: what is wrong with the page is told without signing in
  let what = argument;
  if (command === 'save') {
    what = await readPageFolder(argument);
    const problems = await problemsOfPage(what);
    if (problems.length) throw new Error(problems.map((problem) => `- ${problem}`).join('\n'));
    for (const note of notesOn(what)) say(`Note: ${note}`);
  }
  const client = await signIn(identity, await askPassword());
  try {
    await COMMANDS[command](client, what, options);
  } finally {
    await signOut(client).catch(() => undefined);
  }
};

run().catch((error) => {
  // Never the error itself: it holds the request
  const { status, data } = error.response ?? {};
  const reason = status
    ? `The server answered ${status}${data?.title ? `: ${data.title}` : ''}`
    : error.message;
  process.stderr.write(`Stopped.\n${reason}\n`);
  process.exitCode = 1;
});
