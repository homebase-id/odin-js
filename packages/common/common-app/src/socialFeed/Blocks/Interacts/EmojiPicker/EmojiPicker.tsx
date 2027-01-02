import { onDemand } from '../../../../ui/onDemand';

export const EmojiPicker = onDemand(
  async () => (await import('./EmojiPickerPanel')).EmojiPickerPanel
);
