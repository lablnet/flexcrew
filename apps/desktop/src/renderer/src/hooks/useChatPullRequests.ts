import { useMemo, useState } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import { readChatPullRequest } from '../lib/chatPullRequests.js';
import { useAppCommands } from './useAppCommands.js';

/** Live sidebar icons, backed by the last successful status read of each chat. */
export function useChatPullRequests(sessions: SessionMeta[]) {
  const [revision, setRevision] = useState(0);
  useAppCommands(command => {
    if (command.type === 'chat-pull-request-changed') setRevision(value => value + 1);
  });
  return useMemo(() => new Map(sessions.map(session => [session.name, readChatPullRequest(session.name) ?? undefined])), [sessions, revision]);
}
