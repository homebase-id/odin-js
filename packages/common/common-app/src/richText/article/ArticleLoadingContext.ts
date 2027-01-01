import { createContext, type ReactNode } from 'react';

/** What a page adds to an article's place until the article is drawn there */
export const ArticleLoadingContext = createContext<ReactNode>(null);
