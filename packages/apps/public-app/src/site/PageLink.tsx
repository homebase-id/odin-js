import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PAGE_LINK } from './siteFormat';
import { useSite } from './SiteContext';

/** A link the reader let through: a page of the site, or an address outside it */
export const PageLink = ({
  link,
  className,
  style,
  children,
}: {
  link: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const { hrefOf, site } = useSite();
  const page = PAGE_LINK.exec(link);
  if (page)
    return (
      <Link to={hrefOf(page[1] || site.home)} className={className} style={style}>
        {children}
      </Link>
    );
  const outside = /^https?:/i.test(link) ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return (
    <a href={link} className={className} style={style} {...outside}>
      {children}
    </a>
  );
};
