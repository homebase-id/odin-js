import type { LayoutProps } from '../../CardDesign';
import { PassTicket } from './PassTicket';

export const PassCard = ({ design, data }: LayoutProps) => (
  <PassTicket design={design} data={data} size="card" />
);
