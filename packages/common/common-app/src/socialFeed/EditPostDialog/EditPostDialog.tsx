import { onDemand } from '../../ui/onDemand';

export const EditPostDialog = onDemand(
  async () => (await import('./EditPostDialogPanel')).EditPostDialogPanel
);
