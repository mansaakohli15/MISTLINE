import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type BadgeTone = 'neutral' | 'amber' | 'teal' | 'dashed';

interface SectionCardProps {
  id?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  badgeText?: string;
  badgeTone?: BadgeTone;
  bodyClassName?: string;
  className?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

const BADGE_STYLES: Record<BadgeTone, string> = {
  neutral: 'border-sage-strong bg-mist text-slate-ink',
  amber: 'border-amber-border bg-amber-surface text-amber-warn',
  teal: 'border-teal-muted/35 bg-teal-muted/10 text-teal-deep',
  dashed: 'border-dashed border-sage-strong bg-transparent text-slate-ink',
};

export function SectionCard({
  id,
  eyebrow,
  title,
  subtitle,
  icon: Icon,
  badgeText,
  badgeTone = 'neutral',
  bodyClassName = 'p-5',
  className = '',
  headerRight,
  children,
}: SectionCardProps) {
  return (
    <section
      id={id}
      className={`flex scroll-mt-20 flex-col overflow-hidden rounded-md border border-sage-strong/90 bg-mist-light shadow-[0_1px_2px_rgba(16,28,37,0.04)] ${className}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-sage bg-mist/65 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-sage-strong bg-mist-light text-teal-deep">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            {eyebrow ? (
              <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-teal-muted uppercase">
                {eyebrow}
              </p>
            ) : null}
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-midnight">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-slate-ink">{subtitle}</p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {headerRight}
          {badgeText ? (
            <span
              className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] uppercase ${BADGE_STYLES[badgeTone]}`}
            >
              {badgeText}
            </span>
          ) : null}
        </div>
      </header>

      <div className={`flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
