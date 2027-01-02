import { type ComponentProps, createContext, type FC } from 'react';
import { LinkPreviewItem } from './Link';

export type LinkCardProps = ComponentProps<typeof LinkPreviewItem> & {
  lastModified?: number;
  probablyEncrypted?: boolean;
};

/** Draws a link in a post. The public website has one of its own, which reads nothing but the post's file */
export const LinkCardContext = createContext<FC<LinkCardProps>>(LinkPreviewItem);
