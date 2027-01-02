import 'emoji-picker-element';
import type { Picker } from 'emoji-picker-element';
import type { EmojiClickEvent } from 'emoji-picker-element/shared';
import React, { useEffect } from 'react';
import { IS_DARK_CLASSNAME } from '../../../../hooks/darkMode/useDarkMode';
import { EMOJI_LIST } from '../../../../helpers/emojiDatabase';

export const EmojiPickerPanel = ({ onInput }: { onInput: (val: { unicode: string }) => void }) => {
  const ref = React.useRef<Picker>(null);
  const isDarkMode = document.documentElement.classList.contains(IS_DARK_CLASSNAME);

  useEffect(() => {
    if (!ref.current) return;

    const searchInput = ref.current.shadowRoot?.getElementById('search');
    searchInput?.focus();

    // It comes in the chosen skin tone
    const handler = ({ detail: { unicode } }: EmojiClickEvent) => {
      if (unicode) onInput({ unicode });
    };

    ref.current.addEventListener('emoji-click', handler);
    ref.current.skinToneEmoji = '👍';

    const style = document.createElement('style');
    style.textContent = `.favorites{display:none}`;
    ref.current?.shadowRoot?.appendChild(style);

    return () => {
      ref.current?.removeEventListener('emoji-click', handler);
    };
  }, []);

  return React.createElement('emoji-picker', {
    ref,
    // From the start: set later, the picker has asked for its default list already
    'data-source': EMOJI_LIST,
    class: `${isDarkMode ? 'dark' : 'light'} max-h-[20rem]`,
    style: {
      '--background': 'rgb(var(--color-background))',
      '--category-emoji-size': '1.125rem',
      '--border-radius': '0.375rem',
      '--border-color': 'rgb(var(--color-outline-variant))',
      '--input-border-color': 'rgb(var(--color-outline-variant))',
    },
  });
};
