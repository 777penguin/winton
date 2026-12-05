import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export interface CollapsibleSectionProps {
  title: string;
  icon?: ReactNode;
  badge?: ReactNode;
  headerRight?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  bodyClassName?: string;
}

/** Collapsible card container for Studio tool panel sub-tables. */
export function CollapsibleSection({
  title,
  icon,
  badge,
  headerRight,
  defaultOpen = false,
  children,
  bodyClassName,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-xl border border-white/10 bg-black/30">
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left text-zinc-300 transition-[color,transform] duration-150 ease-out active:scale-[0.98] hover:text-white"
        >
          <ChevronRight
            aria-hidden="true"
            className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ease-out ${
              open ? "rotate-90 text-zinc-200" : ""
            }`}
          />
          {icon && <span className="shrink-0 text-zinc-400">{icon}</span>}
          <span className="truncate text-[10px] font-semibold uppercase tracking-wider">
            {title}
          </span>
          {badge !== undefined && badge !== null && badge !== "" && (
            <span className="ml-auto shrink-0 truncate pl-1 text-[10px] font-medium tabular-nums text-zinc-400">
              {badge}
            </span>
          )}
        </button>

        {headerRight && (
          <div className="flex shrink-0 items-center gap-1">{headerRight}</div>
        )}
      </div>

      {open && (
        <div
          className={
            bodyClassName ?? "space-y-2 border-t border-white/10 px-2.5 pb-2.5 pt-2"
          }
        >
          {children}
        </div>
      )}
    </section>
  );
}
