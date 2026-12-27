import type { ReactNode } from 'react';

/** What a panel tab shows: a heading row (title and one action) over a body that scrolls by itself. */
export function SidebarPanel({ id, title, subtitle, action, children }: { id?: string; labelledBy?: string; title: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-3">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 truncate text-[0.8125rem] font-medium text-white">{title}</h3>
          {subtitle && <p className="m-0 truncate text-2xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">{children}</div>
    </section>
  );
}

const ACTION = 'inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border-0 bg-transparent px-2 py-1 text-2xs font-medium text-brand-lighter transition hover:bg-white/[0.06]';

/** The small text button at the end of a panel heading ("Change", "Open beside chat"). */
export function PanelAction({ label, title, onClick, icon }: { label: string; title?: string; onClick: () => void; icon?: ReactNode }) {
  return <button type="button" onClick={onClick} title={title ?? label} className={ACTION}>{icon}{label}</button>;
}

/** Said in a panel that has nothing to show yet: what goes here and, when there is one, how to fill it. */
export function PanelEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
      <p className="m-0 text-1xs leading-relaxed text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}
