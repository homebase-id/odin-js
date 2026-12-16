import type { LayoutProps } from '../../CardDesign';
import { CoverSpread } from './CoverSpread';

export const CoverCard = ({ design, data }: LayoutProps) => (
  <CoverSpread design={design} data={data} size="card" />
);
