import 'emoji-picker-element';
import React, { useEffect } from 'react';
import { IS_DARK_CLASSNAME } from '../../../../hooks/darkMode/useDarkMode';
import { EMOJI_LIST } from '../../../../helpers/emojiDatabase';

interface EmojiPickerElement extends HTMLElement {
  skinToneEmoji: string;
}

interface EmojiDetail {
  unicode: string;
  tags: string[];
  skintone?: number;
}

interface EmojiEvent {
  detail: {
    emoji: EmojiDetail;
    /** In the chosen skin tone */
    unicode?: string;
    skinTone?: number;
  };
}

export const EmojiPicker = ({ onInput }: { onInput: (val: EmojiDetail) => void }) => {
  const ref = React.useRef<EmojiPickerElement>(null);
  const isDarkMode = document.documentElement.classList.contains(IS_DARK_CLASSNAME);

  useEffect(() => {
    if (!ref.current) return;

    const searchInput = ref.current.shadowRoot?.getElementById('search');
    searchInput?.focus();

    const handler: EventListener = (event) => {
      const { emoji, unicode, skinTone } = (event as unknown as EmojiEvent).detail;
      onInput({ ...emoji, unicode: unicode || emoji.unicode, skintone: skinTone });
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
