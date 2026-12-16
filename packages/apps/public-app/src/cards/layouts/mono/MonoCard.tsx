import type { LayoutProps } from '../../CardDesign';
import { MonoSeal } from './MonoSeal';

export const MonoCard = ({ design, data }: LayoutProps) => (
  <MonoSeal design={design} data={data} size="card" />
);
