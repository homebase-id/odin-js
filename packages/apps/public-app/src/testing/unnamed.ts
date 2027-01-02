type Element = {
  tag: string;
  attributes: Record<string, string>;
  children: (Element | string)[];
  parent?: Element;
};

const VOID = ['img', 'input', 'br', 'hr', 'meta', 'link', 'source'];

// What React writes is always closed, and quotes its attributes
const parse = (html: string) => {
  const root: Element = { tag: '', attributes: {}, children: [] };
  let at = root;
  const all: Element[] = [];
  const parts = html
    .replace(/<!--.*?-->|<!doctype[^>]*>|<(script|style).*?<\/\1>/gis, '')
    .matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/g);
  for (const [text, closes, tag, attributes, isClosed] of parts) {
    if (!tag) at.children.push(text);
    else if (closes) at = at.parent ?? root;
    else {
      const element: Element = { tag, attributes: {}, children: [], parent: at };
      for (const [, name, value] of attributes.matchAll(/([\w:-]+)(?:="([^"]*)")?/g))
        element.attributes[name.toLowerCase()] = value ?? '';
      at.children.push(element);
      all.push(element);
      if (!isClosed && !VOID.includes(tag)) at = element;
    }
  }
  return all;
};

const isLeftOut = ({ attributes }: Element) =>
  attributes['aria-hidden'] === 'true' || /(^|\s)hidden(\s|$)/.test(attributes.class ?? '');
const textOf = (element: Element | string): string => {
  if (typeof element === 'string') return element;
  if (isLeftOut(element)) return '';
  if (element.attributes['aria-label']) return element.attributes['aria-label'];
  return element.tag === 'img'
    ? (element.attributes.alt ?? '')
    : element.children.map(textOf).join('');
};
const isWithinLeftOut = (element: Element): boolean =>
  isLeftOut(element) || (!!element.parent && isWithinLeftOut(element.parent));

const NEEDS_NAME = ['a', 'button', 'select', 'textarea', 'input', 'iframe'];
const ROLES_WITH_NAME = ['link', 'button', 'dialog', 'img'];

/** What a screen reader or a search engine can't tell of a page: where it starts, a picture, or what a link or button is */
export const unnamedIn = (html: string) => {
  const all = parse(html);
  const shown = (element: Element) => {
    const attributes = { ...element.attributes, class: undefined };
    return `<${element.tag} ${JSON.stringify(attributes).slice(0, 200)}>`;
  };
  const isNamed = (element: Element) => {
    const { title, 'aria-labelledby': by } = element.attributes;
    const label = by ? all.find(({ attributes }) => attributes.id === by) : undefined;
    // A field's own text is what can be chosen in it
    const text = element.tag === 'select' ? element.attributes['aria-label'] : textOf(element);
    return [text, title, label && textOf(label)].some((name) => name?.trim());
  };
  const mains = all.filter(({ tag }) => tag === 'main').length;
  return [
    ...(mains === 1 ? [] : [`${mains} <main>s`]),
    ...all
      .filter(({ tag, attributes }) => tag === 'img' && attributes.alt === undefined)
      .map(shown),
    ...all.filter(({ tag, attributes }) => tag === 'a' && !attributes.href).map(shown),
    ...all
      .filter(
        ({ tag, attributes }) =>
          (NEEDS_NAME.includes(tag) && attributes.type !== 'hidden') ||
          ROLES_WITH_NAME.includes(attributes.role)
      )
      .filter((element) => !isWithinLeftOut(element) && !isNamed(element))
      .map(shown),
  ];
};
