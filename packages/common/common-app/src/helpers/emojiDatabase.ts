import type { Database } from 'emoji-picker-element';

/** Our own copy of the list; without an address the library takes it from another company's server */
export const EMOJI_LIST = '/emoji/emoji-data.json';

let database: Promise<Database> | undefined;

/** Shared, and made on first use: making it fetches the list, and the library is fetched for it */
export const emojiDatabase = () => {
  const current = (database ??= makeDatabase());
  // One that couldn't fetch the list never tries again, so the next use makes another
  current
    .then((made) => made.ready())
    .catch(() => {
      if (database === current) database = undefined;
    });
  return current;
};

const makeDatabase = async () => {
  const { Database } = await import('emoji-picker-element');
  return new Database({ dataSource: EMOJI_LIST });
};
