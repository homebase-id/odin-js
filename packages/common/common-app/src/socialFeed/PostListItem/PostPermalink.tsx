import { ReactNode } from 'react';

/**
 * A real link to a post, for inside a card that is itself a FakeAnchor. A plain click bubbles to the
 * card, which navigates; one with a modifier is the browser's (new tab or window). Without a href
 * only the children.
 */
export const PostPermalink = ({ href, children }: { href?: string; children: ReactNode }) =>
  href ? (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) e.stopPropagation();
      }}
      className="rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
    >
      {children}
    </a>
  ) : (
    <>{children}</>
  );
