import type { LayoutProps } from '../../CardDesign';
import { CardSignIn } from '../../parts/SignIn';
import { MonoSeal } from './MonoSeal';

export const MonoPage = ({ design, data }: LayoutProps) => (
  <div className="relative flex min-h-[inherit] flex-col">
    <header className="absolute end-6 top-5 z-10">
      {/* Over the full-bleed banner, so it carries its own surface */}
      <CardSignIn className="rounded-full bg-[var(--card-surface)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-surface-ink)]" />
    </header>
    <MonoSeal design={design} data={data} size="page" />
  </div>
);
