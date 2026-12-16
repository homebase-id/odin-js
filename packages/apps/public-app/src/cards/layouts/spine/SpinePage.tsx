import type { LayoutProps } from '../../CardDesign';
import { CardSignIn } from '../../parts/SignIn';
import { SpineBook } from './SpineBook';

export const SpinePage = ({ design, data }: LayoutProps) => (
  <div className="relative flex min-h-[inherit] flex-col">
    <header className="absolute end-6 top-5 z-10">
      <CardSignIn className="rounded-full border border-[color:var(--card-ink)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-ink)]" />
    </header>
    <SpineBook design={design} data={data} size="page" />
  </div>
);
