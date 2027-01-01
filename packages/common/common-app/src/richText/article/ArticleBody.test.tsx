import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { ArticleBody } from './ArticleBody';
import { ArticleLoadingContext } from './ArticleLoadingContext';

vi.mock('../renderer/RichTextRenderer', () => ({ RichTextRenderer: () => <p>the Slate body</p> }));
vi.mock('./ArticleDocRenderer', () => ({ ArticleDocRenderer: () => <p>the article</p> }));

const draw = (bodyDoc?: object) =>
  renderToStaticMarkup(
    <ArticleLoadingContext value={<i>waiting</i>}>
      <ArticleBody article={{ body: '', bodyDoc } as never} />
    </ArticleLoadingContext>
  );

test('says that it is loading until the article is drawn, and not only until its viewer is there', async () => {
  const doc = { format: 'tiptap-v1', doc: {}, slateHash: '' };
  expect(draw(doc)).toContain('<i>waiting</i><div class="animate-pulse">');

  await import('./ArticleDoc');
  await new Promise((resolve) => setTimeout(resolve));
  expect(draw(doc)).toBe('<i>waiting</i>');

  expect(draw()).toBe('<p>the Slate body</p>');
});
