import { Globe } from 'lucide-react';
import type { BrowserBookmark } from '@flexcrew/core/types/browserProfiles.js';

/** Horizontal bookmarks bar under the toolbar; scrolls sideways when it overflows. */
export function BrowserBookmarksBar({
  bookmarks,
  onOpen,
}: {
  bookmarks: BrowserBookmark[];
  onOpen: (url: string) => void;
}) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] bg-surface-card px-2">
      {bookmarks.length === 0 ? (
        <span className="px-1 text-micro text-subtle-dim">
          Bookmarks you add with the star appear here.
        </span>
      ) : (
        bookmarks.slice(0, 40).map((bookmark) => (
          <button
            key={bookmark.id}
            type="button"
            title={`${bookmark.title}\n${bookmark.url}`}
            onClick={() => onOpen(bookmark.url)}
            className="flex h-6 max-w-40 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-micro text-subtle-light hover:bg-white/[0.08] hover:text-white"
          >
            <Globe className="h-3 w-3 shrink-0 text-subtle" />
            <span className="truncate">{bookmark.title || bookmark.url}</span>
          </button>
        ))
      )}
    </div>
  );
}
