import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { EmojiPicker } from './EmojiPicker';

vi.hoisted(() => {
  vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } });
  vi.stubGlobal('document', { documentElement: { classList: { contains: () => false } } });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));

it('tells the picker where our list is from the start, or it asks another company', () => {
  expect(renderToStaticMarkup(<EmojiPicker onInput={() => {}} />)).toContain(
    '<emoji-picker data-source="/emoji/emoji-data.json"'
  );
});
