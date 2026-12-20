import { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface HeaderProps {
  tagline: string;
  modeLabel?: string;
  modeTone?: 'amber' | 'teal';
}

const NAV_ITEMS = [
  { label: 'Map', href: '#map-panel' },
  { label: 'Observations', href: '#observations-panel' },
  { label: 'Confidence', href: '#confidence-panel' },
  { label: 'Simulator', href: '#simulator-panel' },
];

export function Header({
  tagline,
  modeLabel = 'Local storage · No backend',
  modeTone = 'amber',
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const badgeClass =
    modeTone === 'teal'
      ? 'border-sage/35 bg-teal-muted/25 text-mist'
      : 'border-[#9f6720]/45 bg-[#9f6720]/15 text-[#e7c99d]';
  const dotClass = modeTone === 'teal' ? 'bg-[#8db2b9]' : 'bg-[#c98a3b]';

  return (
    <header className="sticky top-0 z-[500] border-b border-white/10 bg-midnight text-mist">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <a
          href="#top"
          className="group flex min-w-0 items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          {/* Minimal weather-station reticle mark: mast, horizon line, and fog strata */}
          <svg
            viewBox="0 0 32 32"
            width="30"
            height="30"
            aria-hidden="true"
            className="shrink-0 text-mist"
          >
            <rect
              x="1.5"
              y="1.5"
              width="29"
              height="29"
              rx="3"
              fill="#172632"
              stroke="#526F76"
              strokeWidth="1"
            />
            <line
              x1="16"
              y1="6.5"
              x2="16"
              y2="19.5"
              stroke="#E8EFED"
              strokeWidth="1.25"
            />
            <circle cx="16" cy="9" r="2" fill="#E8EFED" />
            <line
              x1="6"
              y1="17.5"
              x2="26"
              y2="17.5"
              stroke="#D4E1DE"
              strokeWidth="1.25"
            />
            <line
              x1="8.5"
              y1="21.5"
              x2="23.5"
              y2="21.5"
              stroke="#526F76"
              strokeWidth="1.25"
            />
            <line
              x1="12"
              y1="25"
              x2="20"
              y2="25"
              stroke="#9F6720"
              strokeWidth="1.5"
            />
          </svg>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-[15px] font-semibold tracking-[0.22em] text-mist sm:text-base">
                MISTLINE
              </h1>
              <span className="hidden font-mono text-[10px] tracking-[0.14em] text-sage/65 uppercase sm:inline">
                Visibility Network
              </span>
            </div>
            <p className="truncate text-[11px] text-sage/75">{tagline}</p>
          </div>
        </a>

        <div className="flex items-center gap-5">
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-sm px-2.5 py-1.5 text-xs font-medium text-sage/85 transition-colors hover:bg-white/8 hover:text-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden h-4 w-px bg-white/15 md:block" aria-hidden="true" />

          <div
            className={`hidden items-center gap-2 rounded-sm border px-2.5 py-1 font-mono text-[10px] font-medium tracking-[0.06em] uppercase sm:inline-flex ${badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
            <span>{modeLabel}</span>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-white/15 text-sage transition-colors hover:bg-white/10 hover:text-mist md:hidden"
          >
            {menuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          aria-label="Mobile"
          className="border-t border-white/10 bg-midnight-soft px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-sm px-3 py-2 text-sm text-sage transition-colors hover:bg-white/8 hover:text-mist"
              >
                {item.label}
              </a>
            ))}
          </div>
          <div
            className={`mt-3 flex items-center gap-2 border-t border-white/10 pt-3 font-mono text-[10px] tracking-[0.06em] uppercase sm:hidden ${
              modeTone === 'teal' ? 'text-sage' : 'text-[#e7c99d]'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
            <span>{modeLabel}</span>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
