import { Database } from 'emoji-picker-element';

/** Our own copy of the list; without an address the library takes it from another company's server */
export const EMOJI_LIST = '/emoji/emoji-data.json';

let database: Database | undefined;

/** One for all, made when it is first asked for: it fetches the list as soon as it is made */
export const emojiDatabase = () => (database ??= new Database({ dataSource: EMOJI_LIST }));
