import { isRecord } from '../cards/overrides';
import { readLink } from './siteFormat';

type Node = Record<string, unknown>;

const PARTS = ['p', 'paragraph', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code_block'];
const BLOCKS = [...PARTS, 'code_line', 'hr'];
const MARKS = ['bold', 'strong', 'italic', 'underline', 'strikethrough', 'code', 'kbd'];
const MAX_NESTING = 20;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

type Rules = {
  /** The address when it may be a link, else undefined: then the words stay, without one */
  link: (url: string) => string | undefined;
  mention: (identity: string) => Node;
};

const words = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;

// Only what the renderer knows, each value of the type it expects, so that no node can make it fail or load something
const check = (raw: unknown, rules: Rules, depth = 0): Node[] => {
  if (!Array.isArray(raw) || depth > MAX_NESTING) return [];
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
      const label = inside.length ? inside : [{ text: address }];
      return url ? [{ type, url, children: label }] : label;
    }
    if (type === 'link') {
      const linkText = words(entry.linkText) ?? '';
      const linkTarget = rules.link(words(entry.linkTarget) ?? '');
      return linkTarget ? [{ type, linkText, linkTarget }] : [{ text: linkText }];
    }
    if (type === 'mention') {
      const identity = words(entry.value)?.replace(/^@/, '');
      return identity ? [rules.mention(identity)] : [];
    }
    if (children.length) return children;
    const marks = Object.fromEntries(MARKS.filter((m) => entry[m] === true).map((m) => [m, true]));
    return plain.map((leaf) => ({ ...leaf, ...marks }));
  });
};

/**
 * Text written in the page's JSON. Its links follow the format's rule, and naming an identity is only a link: the
 * renderer's mention would ask that identity's server for a name, from every visitor's browser.
 */
export const writtenNodes = (raw: unknown, addresses: string[]) =>
  check(raw, {
    link: (url) => readLink(url, addresses),
    mention: (identity) =>
      DOMAIN.test(identity)
        ? { type: 'a', url: `https://${identity}`, children: [{ text: `@${identity}` }] }
        : { text: `@${identity}` },
  });

/** Text from the owner's own profile, as today's pages show it: with any address of this host, and mentions by name */
export const profileNodes = (raw: unknown) =>
  check(raw, {
    link: (url) => (/^(https?:|mailto:|\/(?!\/))/i.test(url.trim()) ? url.trim() : undefined),
    mention: (value) => ({ type: 'mention', value }),
  });
