import type { LayoutProps } from '../../CardDesign';
import { CardSignIn } from '../../parts/SignIn';
import { BentoGrid } from './BentoGrid';

export const BentoPage = ({ design, data }: LayoutProps) => (
  <div className="relative min-h-[inherit] pb-20">
    <header className="flex justify-end px-6 pt-5">
      <CardSignIn className="rounded-full bg-[var(--card-surface)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-surface-ink)]" />
    </header>
    <main className="mx-auto w-full max-w-[1120px] px-10 pt-4">
      <BentoGrid design={design} data={data} size="page" />
    </main>
  </div>
);
