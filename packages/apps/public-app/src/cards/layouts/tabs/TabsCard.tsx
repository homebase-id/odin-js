import type { LayoutProps } from '../../CardDesign';
import { TabsStack } from './TabsStack';

export const TabsCard = ({ design, data }: LayoutProps) => (
  <TabsStack design={design} data={data} size="card" />
);
