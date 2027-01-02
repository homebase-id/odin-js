import { CSSProperties, FC, ReactNode, useEffect, useState } from 'react';
import { t, useLinks, useSocials, LinkType } from '@homebase-id/common-app';
import { Clipboard as ClipboardIcon, Globe, IconProps } from '@homebase-id/common-app/icons';

/** The owner's links and socials in one list, in the owner's order; undefined until both are known */
// eslint-disable-next-line react-refresh/only-export-components
export const useAllLinks = ({
  own,
  social,
}: {
  own?: boolean;
  social?: boolean;
}): LinkType[] | undefined => {
  const { data: links } = useLinks();
  const { data: socials } = useSocials();

  if (!socials || (!links && !social)) return undefined;
  return [
    ...(social ? socials : []),
    ...((own && links) || []).map((link) => ({
      icon: Globe,
      link: link.target,
      copyText: undefined,
      priority: link.priority,
      children: link.text,
    })),
  ].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
};

const Links = ({
  className,
  style,
  includeSocials,
  direction,
}: {
  className?: string;
  style?: 'secondary';
  includeSocials?: boolean;
  direction: 'col' | 'row';
}) => {
  const allLinks = useAllLinks({ own: true, social: includeSocials });

  if (!allLinks) return null;
  const flexDir = direction === 'col' ? 'flex-col' : 'flex-row';

  return (
    <div className={`-m-2 flex ${flexDir} flex-wrap ${className}`}>
      {allLinks.map((link, index) => (
        <BetterLink
          key={index}
          {...link}
          style={style}
          className={direction === 'col' ? 'px-4 py-3' : 'px-3 py-2'}
        />
      ))}
    </div>
  );
};

export const BetterLink = ({
  icon: Icon,
  link,
  copyText,
  children,
  style,
  className,
  look,
}: {
  icon: FC<IconProps>;
  link: string;
  copyText?: string;
  children: ReactNode;
  style?: 'secondary';
  className?: string;
  // Replaces the button's own look
  look?: { className: string; style?: CSSProperties };
}) => {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    setTimeout(() => {
      setIsCopied(false);
    }, 2000);
  }, [isCopied]);

  const shown = {
    className:
      look?.className ??
      `relative m-2 flex flex-row hover:shadow-lg ${
        style === 'secondary'
          ? `rounded border hover:bg-background`
          : `rounded border-0 bg-primary text-primary-contrast transition-colors hover:bg-primary hover:bg-opacity-80`
      } ${className ?? ''}`,
    style: look?.style,
  };
  const icon = (
    <Icon
      className={`my-auto ${look ? 'shrink-0' : style === 'secondary' ? 'mr-2' : 'mr-5'} h-5 w-5`}
    />
  );

  return copyText ? (
    <button
      type="button"
      {...shown}
      // Of itself a button centres its text, and the links beside it don't
      className={`[text-align:inherit] ${shown.className}`}
      onClick={() => {
        setIsCopied(true);
        navigator.clipboard.writeText(copyText);
      }}
    >
      {icon}
      <div className="flex w-full flex-row">
        {children}
        <ClipboardIcon className="ml-auto h-5 w-5" />
      </div>
      {isCopied && (
        <div className="absolute inset-0 z-10 flex w-full flex-row items-center justify-center">
          <span className="rounded-lg bg-background/75 px-2 py-1 text-foreground shadow-lg">
            {t('Copied')}
          </span>
        </div>
      )}
    </button>
  ) : (
    <a
      href={link}
      {...shown}
      target="_blank"
      rel={'noopener noreferrer'}
      aria-label={children ? undefined : link}
    >
      {icon}
      {children}
    </a>
  );
};

export default Links;
