import { createElement } from 'react';
import { Link } from 'react-router-dom';
import { markdownToRichText, RichTextRenderer } from '@homebase-id/common-app';
import { PAGE_LINK, readLink } from './siteFormat';
import { useSite } from './SiteContext';
import { HEADING_CLASS } from './siteLook';
import type { Rank } from './outline';

type RichTextBody = string | Record<string, unknown>[];

/** Rich text of the site: its headings follow the page's, and a link to a page of the site stays in it */
export const RichText = ({
  body,
  rank,
  className,
}: {
  body: RichTextBody;
  rank: Rank;
  className?: string;
}) => {
  const { hrefOf, site } = useSite();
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
        const page = type === 'a' && PAGE_LINK.exec(String(attributes?.url));
        return page ? <Link to={hrefOf(page[1] || site.home)}>{children}</Link> : undefined;
      }}
    />
  );
};

export const Markdown = ({
  markdown,
  ...props
}: {
  markdown: string;
  rank: Rank;
  className?: string;
}) => {
  const { site } = useSite();
  const addresses = site.pages.map((page) => page.address);
  const body = markdownToRichText(markdown, (url) => !!readLink(url, addresses));
  return <RichText body={(body as RichTextBody | undefined) ?? markdown} {...props} />;
};
