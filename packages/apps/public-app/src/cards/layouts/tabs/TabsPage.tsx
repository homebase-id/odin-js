import type { LayoutProps } from '../../CardDesign';
import { CardSignIn } from '../../parts/SignIn';
import { TabsStack } from './TabsStack';

export const TabsPage = ({ design, data }: LayoutProps) => (
  <div className="relative flex min-h-[inherit] flex-col">
    <header className="flex justify-end px-6 pt-5">
      <CardSignIn className="rounded-full border border-[color:var(--card-ink)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-ink)]" />
    </header>
    <TabsStack design={design} data={data} size="page" />
  </div>
);
