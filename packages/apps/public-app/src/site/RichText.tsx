import { createElement } from 'react';
import { markdownToRichText, RichTextRenderer } from '@homebase-id/common-app';
import { PageLink } from './PageLink';
import { profileNodes, writtenNodes } from './richTextNodes';
import { PAGE_LINK, readLink } from './siteFormat';
import { useSite } from './SiteContext';
import { HEADING_CLASS } from './siteLook';

type Look = { rank: number; className?: string };

const useAddresses = () => useSite().site.pages.map((page) => page.address);

// Headings follow the page's, and a link to a page of the site stays in it
const Nodes = ({ body, rank, className }: Look & { body: string | Record<string, unknown>[] }) => {
  const addresses = useAddresses();
  return (
    <RichTextRenderer
      body={body}
      className={`[&_a]:underline [&_a]:underline-offset-4 [&_li+li]:mt-1 [&_p:last-child]:mb-0 [&_p]:mb-[0.8em] ${
        typeof body === 'string' ? 'whitespace-pre-line' : ''
      } ${className ?? ''}`}
      renderElement={({ type, attributes }, children) => {
        const heading = /^h([1-3])$/.exec(type ?? '');
        if (heading)
          return createElement(
            `h${Math.min(rank + Number(heading[1]) - 1, 6)}`,
            { className: `${HEADING_CLASS} mb-2 mt-6 text-xl first:mt-0` },
            children
          );
        const link = type === 'a' ? readLink(attributes?.url, addresses) : undefined;
        return link && PAGE_LINK.test(link) ? (
          <PageLink link={link}>{children}</PageLink>
        ) : undefined;
      }}
    />
  );
};

/** Formatted text from the owner's profile */
export const ProfileText = ({ text, ...look }: Look & { text: unknown }) => {
  const body = typeof text === 'string' ? text : profileNodes(text);
  return body.length ? <Nodes body={body} {...look} /> : null;
};

/** Text written for the page */
export const Markdown = ({ markdown, ...look }: Look & { markdown: string }) => {
  const addresses = useAddresses();
  return <Nodes body={nodesOf(markdown, addresses) ?? markdown} {...look} />;
};

const nodesOf = (markdown: string, addresses: string[]) => {
  try {
    // Which links stay is for writtenNodes, which keeps the words of the others
    const nodes = markdownToRichText(markdown, () => true);
    return nodes && writtenNodes(nodes, addresses);
  } catch {
    // Thousands of nested quotes are too deep for the parser; the text is then shown as it is written
    return undefined;
  }
};
