import { USER_MESSAGE_PREVIEW_LINES, useUserMessagePreview } from '../../hooks/useUserMessagePreview.js';

export function UserMessageText({ text }: { text: string }) {
  const preview = useUserMessagePreview(text);
  return (
    <>
      <div
        id={preview.id}
        className="overflow-hidden text-sm leading-relaxed"
        style={{ maxHeight: preview.expanded ? undefined : `${USER_MESSAGE_PREVIEW_LINES}lh` }}
      >
        <p ref={preview.ref} className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere] text-white/95">{text}</p>
      </div>
      {preview.overflowing && (
        <button
          type="button"
          aria-expanded={preview.expanded}
          aria-controls={preview.id}
          onClick={preview.toggle}
          className="mt-2 rounded text-xs font-medium text-brand-lighter hover:underline focus-visible:outline focus-visible:outline-2"
        >
          {preview.expanded ? 'Read less' : 'Read more'}
        </button>
      )}
    </>
  );
}
