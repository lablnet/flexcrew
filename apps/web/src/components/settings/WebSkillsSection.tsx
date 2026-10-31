import { useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';

export interface WebSkillEntry {
  id: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
}

const STORAGE_KEY = 'flexcrew.web.skills.v1';

function loadSkills(): WebSkillEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as WebSkillEntry[]) : [];
  } catch {
    return [];
  }
}

/** Settings → Skills: create and toggle reusable SKILL.md instruction blocks for web chats. */
export function WebSkillsSection() {
  const [skills, setSkills] = useState<WebSkillEntry[]>(loadSkills);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');

  const persist = (next: WebSkillEntry[]) => {
    setSkills(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const add = () => {
    if (!name.trim() || !instructions.trim()) return;
    persist([
      ...skills,
      {
        id: crypto.randomUUID(),
        name: name.trim().toLowerCase().replace(/\s+/g, '-'),
        description: description.trim() || 'Custom web skill',
        instructions: instructions.trim(),
        enabled: true,
      },
    ]);
    setName('');
    setDescription('');
    setInstructions('');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Sparkles className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Skills</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Reusable instruction packs (<code className="font-mono text-xs">SKILL.md</code>) you can invoke with <code className="font-mono text-xs">@skill-name</code> in any chat.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
        <h3 className="m-0 text-sm font-semibold text-white">New skill</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Skill slug (e.g. code-review)"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description"
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
        </div>
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={4} placeholder="Markdown instructions for the agent..."
          className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 font-mono text-xs text-white outline-none focus:border-brand" />
        <button type="button" onClick={add} disabled={!name.trim() || !instructions.trim()}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" /> Save skill
        </button>
      </section>

      {skills.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="divide-y divide-white/[0.06]">
            {skills.map((skill) => (
              <div key={skill.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="m-0 font-mono text-sm font-medium text-white">@{skill.name}</p>
                  <p className="m-0 mt-0.5 text-xs text-subtle">{skill.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <input type="checkbox" aria-label={`Enable ${skill.name}`} checked={skill.enabled}
                    onChange={(e) => persist(skills.map((x) => x.id === skill.id ? { ...x, enabled: e.target.checked } : x))}
                    className="h-4 w-4 accent-brand" />
                  <button type="button" aria-label={`Delete ${skill.name}`} onClick={() => persist(skills.filter((x) => x.id !== skill.id))}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:bg-red-500/15 hover:text-red-300">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
