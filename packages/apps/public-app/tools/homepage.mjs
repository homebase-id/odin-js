#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { ApiType, BaseDotYouClient } from '@homebase-id/js-lib/core';
import {
  aesGcmEncryptWithEccSharedSecret,
  createEccPair,
  exportEccPublicKey,
  getEccSharedSecret,
  importRemotePublicEccKey,
  pbkdf2HmacSha256,
} from '@homebase-id/js-lib/auth';
import {
  base64ToUint8Array,
  getRandom16ByteArray,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '@homebase-id/js-lib/helpers';
import { getProfileAttributes } from '@homebase-id/js-lib/profile';
import {
  activateClassic,
  activateSite,
  getOwnSites,
  HomePageAttributes,
  HomePageConfig,
  problemsOfPage,
  saveOwnSite,
} from '@homebase-id/js-lib/public';
import { notesOn, readPageFolder } from './pageFolder.mjs';

const USAGE = `Puts a page you made on your Homebase homepage. See packages/apps/public-app/README.md.

  node homepage.mjs <identity> save <folder> --name <name> [--replace <id>] [--activate]
  node homepage.mjs <identity> list
  node homepage.mjs <identity> activate <id>
  node homepage.mjs <identity> classic

save      saves the folder's index.html, with its css and pictures, as a private site, and prints
          the address to test it at. --replace puts it in the place of a site you saved before.
          --activate also makes it the homepage.
list      your sites, with the active one marked
activate  makes a saved site the homepage
classic   goes back to the homepage without a site of your own; your sites stay

The owner's password is asked for, or read from HOMEBASE_PASSWORD.`;

const say = (line = '') => process.stdout.write(`${line}\n`);
// js-lib logs whole requests when one fails, with the session in them
for (const method of ['debug', 'error', 'info', 'log', 'warn']) console[method] = () => undefined;

const askPassword = async () => {
  if (process.env.HOMEBASE_PASSWORD) return process.env.HOMEBASE_PASSWORD;
  const { stdin, stderr } = process;
  if (!stdin.isTTY) throw new Error('Set HOMEBASE_PASSWORD: there is no one here to ask');
  stderr.write("The owner's password: ");
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  let password = '';
  try {
    for await (const typed of stdin.iterator({ destroyOnReturn: false }))
      for (const key of typed) {
        if (key === '\r' || key === '\n') return password;
        if (key === '\u0003') throw new Error('Stopped');
        password = key === '\u007f' || key === '\b' ? password.slice(0, -1) : password + key;
      }
    return password;
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
    stderr.write('\n');
  }
};

const hash = async (password, salt64) =>
  uint8ArrayToBase64(await pbkdf2HmacSha256(password, base64ToUint8Array(salt64)));

/** Signs in as the owner console does (its AuthenticationHelper.ts): the password itself is never sent */
const signIn = async (hostIdentity, password) => {
  const options = { api: ApiType.Owner, hostIdentity };
  const http = new BaseDotYouClient(options).createAxiosClient({ overrideEncryption: true });
  const { data: nonce } = await http.get('/auth/owner/nonce');
  const [hpwd64, kek64] = await Promise.all([
    hash(password, nonce.saltPassword64),
    hash(password, nonce.saltKek64),
  ]);
  const hostKey = await importRemotePublicEccKey(
    uint8ArrayToBase64(stringToUint8Array(nonce.publicJwk))
  );
  const ownKey = await createEccPair();
  const secret = await getEccSharedSecret(ownKey.privateKey, hostKey, nonce.nonce64);
  const proof = { hpwd64, kek64, secret: uint8ArrayToBase64(getRandom16ByteArray()) };
  const encrypted = await aesGcmEncryptWithEccSharedSecret(
    new Uint8Array(secret),
    base64ToUint8Array(nonce.nonce64),
    stringToUint8Array(JSON.stringify(proof))
  );
  const response = await http
    .post('/auth/owner', {
      nonce64: nonce.nonce64,
      nonceHashedPassword64: await hash(hpwd64, nonce.nonce64),
      crc: nonce.crc,
      gcmEncrypted64: uint8ArrayToBase64(encrypted),
      publicKeyJwk: await exportEccPublicKey(ownKey.publicKey),
    })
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

const getSettings = async (client) => {
  const drive = HomePageConfig.DefaultDriveId;
  const [theme] = await getProfileAttributes(client, drive, undefined, [HomePageAttributes.Theme]);
  return theme?.fileMetadata.appData.content?.data ?? {};
};
const isOff = ({ themeId }) => !themeId || `${themeId}` === '0';

const activate = async (client, id) => {
  await activateSite(client, id);
  const root = client.getRoot();
  say(
    isOff(await getSettings(client))
      ? 'It is active, but the homepage is switched off: visitors see it when you turn that on again'
      : `It is the homepage now: ${root}/`
  );
};

const COMMANDS = {
  save: async (client, page, { name, replace, activate: isToActivate }) => {
    const { fileId } = await saveOwnSite(
      client,
      { name, kind: 'page', ...page },
      { fileId: replace }
    );
    say(`Saved "${name}" with ${page.files.length} files. Its id is ${fileId}`);
    say(`Test it, signed in as the owner: ${client.getRoot()}/home-preview?own=${fileId}`);
    if (isToActivate) await activate(client, fileId);
  },
  list: async (client) => {
    const [sites, settings] = await Promise.all([getOwnSites(client), getSettings(client)]);
    if (!sites.length) say('No sites');
    for (const { fileId, fileMetadata } of sites) {
      const { name, kind } = fileMetadata.appData.content;
      const saved = new Date(fileMetadata.updated).toISOString().slice(0, 16).replace('T', ' ');
      const mark = settings.site && settings.siteId === fileId ? '  (active)' : '';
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
      activate: { type: 'boolean' },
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
    (command === 'save'
      ? !!values.name?.trim()
      : !values.name && !values.replace && !values.activate);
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
    for (const note of notesOn(what.document)) say(`Note: ${note}`);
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
