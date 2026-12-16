import type { LayoutProps } from '../../CardDesign';
import { CardSignIn } from '../../parts/SignIn';
import { CoverSpread } from './CoverSpread';

export const CoverPage = ({ design, data }: LayoutProps) => (
  <div className="relative min-h-[inherit]">
    <header className="flex justify-end px-6 pt-5">
      <CardSignIn className="rounded-full border border-[color:var(--card-ink)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-ink)]" />
    </header>
    <CoverSpread design={design} data={data} size="page" />
  </div>
);
