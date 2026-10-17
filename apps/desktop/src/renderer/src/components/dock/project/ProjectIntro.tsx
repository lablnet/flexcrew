import { Info } from 'lucide-react';

/** Says what the Project pane is for, in plain words, for someone who opens it for the first time. */
export function ProjectIntro() {
  return (
    <aside aria-label="About the project index" className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <Info size={16} className="mt-0.5 shrink-0 text-brand-lighter" aria-hidden />
      <div className="min-w-0 space-y-1 text-xs leading-relaxed text-subtle">
        <p className="m-0 text-sm font-medium text-white">What is this?</p>
        <p className="m-0">FlexCrew keeps a small map of your code: where each function, class and type is declared, and which files import which. The agent looks things up in it instead of reading every file, so it finds the right code faster and uses fewer tokens.</p>
        <p className="m-0">The map is built and stored on this computer, and nothing in it is sent anywhere. You can browse it below, switch it off for this project, or delete it at any time.</p>
      </div>
    </aside>
  );
}
