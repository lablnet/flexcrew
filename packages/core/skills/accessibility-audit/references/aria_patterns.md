# ARIA Authoring Practices Reference Patterns

Comprehensive patterns for building accessible interactive components according to WAI-ARIA 1.2 authoring guidelines.

---

## 1. Disclosure / Accordion Pattern

```tsx
interface AccordionProps {
  id: string;
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export function AccordionItem({ id, title, isOpen, onToggle, children }: AccordionProps) {
  const headerId = `${id}-header`;
  const panelId = `${id}-panel`;

  return (
    <div className="border-b border-slate-200">
      <h3>
        <button
          id={headerId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="w-full py-4 flex justify-between items-center text-left font-medium text-slate-900 focus-visible:outline-indigo-600"
        >
          <span>{title}</span>
          <ChevronIcon className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      <div
        id={panelId}
        role="region"
        aria-labelledby={headerId}
        hidden={!isOpen}
        className="pb-4 text-slate-600"
      >
        {children}
      </div>
    </div>
  );
}
```

---

## 2. Tabs Pattern

```tsx
interface Tab {
  id: string;
  label: string;
  content: React.ReactNode;
}

export function Tabs({ tabs, activeId, onChange }: { tabs: Tab[]; activeId: string; onChange: (id: string) => void }) {
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex = index;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;
    else return;

    e.preventDefault();
    onChange(tabs[nextIndex].id);
  };

  return (
    <div>
      <div role="tablist" aria-label="Feature Views" className="flex border-b border-slate-200">
        {tabs.map((tab, idx) => {
          const isSelected = tab.id === activeId;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`px-4 py-2 font-medium border-b-2 ${
                isSelected ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab.id}`}
          hidden={tab.id !== activeId}
          tabIndex={0}
          className="py-4 focus-visible:outline-indigo-600"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
```

