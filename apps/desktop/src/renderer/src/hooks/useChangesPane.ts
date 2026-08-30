import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileChange, SessionChanges } from '@flexcrew/core/services/review/changes.js';
import { changesAsDiff } from '@flexcrew/core/services/review/reviewDiff.js';
import { addComment, commentCounts, commentProblem, formatReviewMessage, removeComment, type ReviewComment } from '../lib/reviewComments.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

interface ChangesPaneOptions {
  open: boolean;
  /** The chat whose changes are shown; comments belong to it. */
  sessionName: string | undefined;
  /** Sends a message through the chat's normal queue. */
  send: (text: string) => void;
  onClose: () => void;
}

/**
 * The Changes pane: loads what the chat changed, tracks the selected file and the lines selected
 * in it, collects line comments and sends them as one message, and reverts a single file.
 */
export function useChangesPane({ open, sessionName, send, onClose }: ChangesPaneOptions) {
  const [changes, setChanges] = useState<SessionChanges | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ startLine: number; endLine: number } | null>(null);
  const [note, setNote] = useState('');
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const nextId = useRef(0);

  // Only the newest request may show its answer: a slow one for the chat that was open before must not replace it.
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const next = await window.agentApi.getSessionChanges();
      if (ticket !== latest.current) return;
      setChanges(next);
      setSelectedPath(current => (current && next.files.some(file => file.path === current) ? current : next.files[0]?.path ?? null));
    } catch (failure) {
      if (ticket !== latest.current) return;
      setChanges(null);
      setError(ipcErrorMessage(failure, 'The changes could not be loaded.'));
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, []);

  // Also when the open chat changes: its changes are loaded again, not left blank.
  useEffect(() => { if (open) void refresh(); }, [open, refresh, sessionName]);
  // Comments are about one chat's changes; another chat starts clean.
  useEffect(() => { setComments([]); setNote(''); setSelection(null); setChanges(null); setSelectedPath(null); }, [sessionName]);

  const selected = useMemo<FileChange | null>(() => changes?.files.find(file => file.path === selectedPath) ?? null, [changes, selectedPath]);

  // A finding's "Show" asks for a file; it is selected as soon as the list has it (also after the list loads).
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    if (wanted && changes?.files.some(file => file.path === wanted)) { setSelectedPath(wanted); setSelection(null); setWanted(null); }
  }, [wanted, changes]);
  const show = useCallback((path: string) => setWanted(path), []);

  /** Copy what the chat changed as one unified diff (a patch `git apply` reads). */
  const [copied, setCopied] = useState(false);
  const copyPatch = useCallback(async () => {
    if (!changes || changes.files.length === 0) return;
    try {
      await navigator.clipboard.writeText(changesAsDiff(changes, 5_000_000));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('The patch could not be copied.');
    }
  }, [changes]);

  const select = useCallback((path: string) => { setSelectedPath(path); setSelection(null); setError(null); }, []);

  const draft = selected && selection ? { file: selected.path, startLine: selection.startLine, endLine: selection.endLine, text: selected.after ?? '', note } : null;
  const problem = draft ? commentProblem(comments, draft) : 'Select a line first.';

  const addCurrent = useCallback(() => {
    if (!draft || commentProblem(comments, draft)) return;
    setComments(current => addComment(current, draft, `comment-${++nextId.current}`));
    setNote('');
  }, [comments, draft]);

  const sendAll = useCallback(() => {
    const message = formatReviewMessage(comments);
    if (!message) return;
    send(message);
    setComments([]);
    onClose();
  }, [comments, send, onClose]);

  /** Reject one file's change. Nothing is written when the file changed after it was shown. */
  const revert = useCallback(async (file: FileChange) => {
    setBusyPath(file.path);
    setError(null);
    try {
      const result = await window.agentApi.revertSessionFile(file);
      if (result.status === 'stale') setError(`${file.path} changed after it was loaded, so it was not reverted. The list has been refreshed.`);
      else setComments(current => current.filter(comment => comment.file !== file.path));
      await refresh();
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The file could not be reverted.'));
    } finally {
      setBusyPath(null);
    }
  }, [refresh]);

  return {
    changes, loading, error, selected, selection, note, comments, busyPath,
    counts: useMemo(() => commentCounts(comments), [comments]),
    /** Why the current draft cannot be added (shown as a hint), or null. */
    problem: note.trim() || !selection ? problem : null,
    canAdd: !problem,
    copied, copyPatch, refresh, select, show, setSelection, setNote, addCurrent, sendAll, revert,
    remove: useCallback((id: string) => setComments(current => removeComment(current, id)), []),
  };
}

export type ChangesPaneController = ReturnType<typeof useChangesPane>;
