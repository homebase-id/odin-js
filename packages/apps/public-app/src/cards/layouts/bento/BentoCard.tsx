import type { LayoutProps } from '../../CardDesign';
import { BentoGrid } from './BentoGrid';

export const BentoCard = ({ design, data }: LayoutProps) => (
  <BentoGrid
    design={design}
    data={data}
    size="card"
    className="min-h-[inherit] content-start p-3.5"
  />
);
