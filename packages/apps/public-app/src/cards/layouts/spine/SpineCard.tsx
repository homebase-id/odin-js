import type { LayoutProps } from '../../CardDesign';
import { SpineBook } from './SpineBook';

export const SpineCard = ({ design, data }: LayoutProps) => (
  <SpineBook design={design} data={data} size="card" />
);
