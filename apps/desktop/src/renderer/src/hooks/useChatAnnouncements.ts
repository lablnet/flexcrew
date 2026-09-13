import { useEffect, useRef } from 'react';
import { announcementText, announcementsBetween, type ActivityLike, type ChatAnnouncement } from '@flexcrew/core/services/voice/chatAnnouncements.js';

/** More than this many unspoken announcements are dropped (the sidebar and inbox still show them). */
const MAX_PENDING = 20;
const RETRY_MS = 1500;

interface Options {
  /** A call is up and the user wants chats announced. */
  enabled: boolean;
  activity: ActivityLike;
  /** The chat the call is in; its own events are already part of the call. */
  callChat: string;
  titleOf: (sessionName: string) => string;
  /** FlexCrew is quiet and nothing it is saying would be cut off. */
  quiet: boolean;
  /** Say it; false when the engine could not right now (it is tried again). */
  announce: (text: string) => boolean;
}

/**
 * Says "X finished" / "Y needs your approval" during a call. It only reports what changed since
 * the call started (no backlog), waits until FlexCrew is quiet, and never approves or answers
 * anything: it speaks, and the user decides in the app.
 */
export function useChatAnnouncements({ enabled, activity, callChat, titleOf, quiet, announce }: Options): void {
  const previous = useRef<ActivityLike>(activity);
  const pending = useRef<ChatAnnouncement[]>([]);
  const latest = useRef({ titleOf, announce });
  latest.current = { titleOf, announce };

  // What is new since the last activity update. Without an active call, only remember the state.
  useEffect(() => {
    if (enabled) {
      const fresh = announcementsBetween(previous.current, activity, callChat);
      pending.current = [...pending.current, ...fresh].slice(-MAX_PENDING);
    } else {
      pending.current = [];
    }
    previous.current = activity;
  }, [activity, enabled, callChat]);

  // Say what is waiting once it is quiet; try again shortly when the engine was busy.
  useEffect(() => {
    if (!enabled || !quiet) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (pending.current.length === 0) return;
      const text = announcementText(pending.current, latest.current.titleOf);
      if (!text) return;
      if (latest.current.announce(text)) pending.current = [];
      else timer = setTimeout(flush, RETRY_MS);
    };
    flush();
    return () => clearTimeout(timer);
  }, [enabled, quiet, activity]);
}
