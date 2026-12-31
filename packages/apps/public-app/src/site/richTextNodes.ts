import { isRecord } from '../cards/overrides';
import { readLink } from './siteFormat';

type Node = Record<string, unknown>;

const PARTS = ['p', 'paragraph', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code_block'];
const BLOCKS = [...PARTS, 'code_line', 'hr'];
const MARKS = ['bold', 'strong', 'italic', 'underline', 'strikethrough', 'code', 'kbd'];
const MAX_NESTING = 20;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

type Rules = {
  /** The address when it may be a link; without one only the words stay */
  link: (url: string) => string | undefined;
  mention: (identity: string) => Node[];
};

const words = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;

// The words in nodes however deep, so with a list of what is left instead of a call for each
const wordsIn = (nodes: unknown[]) => {
  const found: string[] = [];
  const left = [...nodes].reverse();
  while (left.length) {
    const node = left.pop();
    const own = isRecord(node) ? (node.text ?? node.linkText ?? node.value) : node;
    found.push(words(own) ?? '');
    if (isRecord(node) && Array.isArray(node.children)) left.push(...[...node.children].reverse());
  }
  return found.join(' ').replace(/\s+/g, ' ').trim();
};

// An address in a sentence without what ends the sentence, or what it stands between
const withoutSentence = (address: string): string => {
  const last = address.slice(-1);
  const opens = { ')': '(', ']': '[' }[last];
  const isPart = opens
    ? address.split(opens).length >= address.split(last).length
    : !/[.,;:!?"'>»”’]/.test(last);
  return isPart ? address : withoutSentence(address.slice(0, -1));
};

// Only what the renderer knows, each value of the type it expects, so that no node makes it fail or load something
const check = (raw: unknown, rules: Rules, depth = 0): Node[] => {
  if (!Array.isArray(raw)) return [];
  if (depth > MAX_NESTING) {
    const text = wordsIn(raw);
    return text ? [{ text }] : [];
  }
  return raw.flatMap((entry): Node[] => {
    const text = words(isRecord(entry) ? entry.text : entry);
    const plain = text === undefined ? [] : [{ text }];
    if (!isRecord(entry)) return plain;

    const { type } = entry;
    const children = check(entry.children, rules, depth + 1);
    const inside = children.length ? children : plain;
    if (typeof type === 'string' && BLOCKS.includes(type)) return [{ type, children: inside }];
    if (type === 'a') {
      const address = words(entry.url) ?? '';
      const url = rules.link(address);
      const bare = entry.text === entry.url ? withoutSentence(address) : address;
      if (url && bare !== address)
        return [
          { type, url: bare, children: [{ text: bare }] },
          { text: address.slice(bare.length) },
        ];
      return url ? [{ type, url, children: inside.length ? inside : [{ text: address }] }] : inside;
    }
    if (type === 'link') {
      const linkText = words(entry.linkText) ?? '';
      const linkTarget = rules.link(words(entry.linkTarget) ?? '');
      return linkTarget ? [{ type, linkText, linkTarget }] : [{ text: linkText }];
    }
    if (type === 'mention') {
      const value = words(entry.value);
      return value ? rules.mention(value) : [];
    }
    if (children.length) return children;
    const marks = Object.fromEntries(MARKS.filter((m) => entry[m] === true).map((m) => [m, true]));
    return plain.map((leaf) => ({ ...leaf, ...marks }));
  });
};

// Text of the page: an identity is only a link, as the renderer's mention asks its server for a name from every browser
export const writtenNodes = (raw: unknown, addresses: string[]) =>
  check(raw, {
    link: (url) => readLink(url, addresses),
    mention: (value) => {
      // The parser takes the line break before a mention for the @
      const before = value.startsWith('@') ? [{ text: '\n' }] : [];
      const name = value.replace(/^@/, '');
      const identity = name.replace(/[^a-z0-9]+$/i, '');
      if (!DOMAIN.test(identity)) return [...before, { text: `@${name}` }];
      const link = { type: 'a', url: `https://${identity}`, children: [{ text: `@${identity}` }] };
      const rest = name.slice(identity.length);
      return [...before, link, ...(rest ? [{ text: rest }] : [])];
    },
  });

// Text of the owner's profile, as today's pages show it: with any address of this host, and mentions by name
export const profileNodes = (raw: unknown) =>
  check(raw, {
    link: (url) => (/^(https?:|mailto:|\/(?!\/))/i.test(url.trim()) ? url.trim() : undefined),
    mention: (value) => [{ type: 'mention', value: value.replace(/^@/, '') }],
  });
