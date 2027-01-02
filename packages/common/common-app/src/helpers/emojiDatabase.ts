import { Database } from 'emoji-picker-element';

/** Our own copy of the list; without an address the library takes it from another company's server */
export const EMOJI_LIST = '/emoji/emoji-data.json';

let database: Database | undefined;

/** Shared, and made on first use: making it fetches the list */
export const emojiDatabase = () => {
  const current = (database ??= new Database({ dataSource: EMOJI_LIST }));
  // One that couldn't fetch the list never tries again, so the next use makes another
  current.ready().catch(() => {
    if (database === current) database = undefined;
  });
  return current;
};
