import type { PilotPresence } from '@flexcrew/core/services/flexPilot/session/pilotPresence.js';
import type { WebContents } from 'electron';
import { crewCharacterForMode, pickShownApproval, type CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import {
  announcementText,
  announcementsBetween,
  derivePresenceMood,
  shortModelLabel,
  type PresenceApprovalSummary,
  type PresenceChatCounts,
  type VoiceCallPhase,
  type VoicePresenceSnapshot,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { VoicePresenceWire } from '../../shared/types/voice.js';
import { NO_SESSION_ACTIVITY, type SessionActivity } from '../../shared/sessionActivity.js';
import { desktopSettings } from '../settings/settingsService.js';
import { loadManagedAvatarDataUrl } from '../crew/crewAvatar.js';
import { sanitizePresencePatch } from './presencePatch.js';
import { summarizeApproval, type ShownApproval } from '../crew/crewApprovals.js';

interface InternalPresenceState {
  callActive: boolean;
  callPhase: VoiceCallPhase;
  callStatusText: string;
  dictating: boolean;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  inputLevel: number;
  outputLevel: number;
  agentProcessing: boolean;
  activeToolLabel: string | null;
  activeMode: AgentMode;
  sessionName: string;
  modelLabel: string;
  lastReplyPreview?: string;
  recentCompletion: boolean;
  hasError: boolean;
  crewVisible: boolean;
}

/** Preference-derived presence fields, cached so broadcasts never read settings or credentials. */
interface PresencePreferences {
  configuredCharacter: CrewCharacterId;
  followAgentMode: boolean;
  avatarDataUrl: string | undefined;
  announceChats: boolean;
}

/** Renderers that receive presence broadcasts (primary window + Desktop Crew). */
export type PresenceTargetProvider = () => Array<WebContents | null | undefined>;

/** At most ~15 broadcasts per second; bursts collapse into one trailing send. */
const MIN_BROADCAST_INTERVAL_MS = 66;
/** How long a notice such as "Fix login finished" stays up. */
const NOTICE_MS = 7000;

/**
 * Single host-side presence bus synchronizing agent turns, tool activity, approvals,
 * and live voice/audio levels across the main FlexCrew window and the floating Desktop Crew window.
 *
 * Broadcasts are coalesced, preference-derived fields are cached until `notifySettingsChanged`,
 * the (large) custom avatar data URL is sent to each renderer only when it changes, and only the
 * injected targets receive updates.
 */
class VoicePresenceBus {
  private state: InternalPresenceState = {
    callActive: false,
    callPhase: 'idle',
    callStatusText: 'Ready',
    dictating: false,
    micMuted: false,
    cameraEnabled: false,
    screenShareEnabled: false,
    inputLevel: 0,
    outputLevel: 0,
    agentProcessing: false,
    activeToolLabel: null,
    activeMode: 'cowork',
    sessionName: 'default',
    modelLabel: '',
    recentCompletion: false,
    hasError: false,
    crewVisible: false,
  };

  /** Outstanding approvals of the open chat, in arrival order. */
  private readonly pendingApprovals = new Map<string, PresenceApprovalSummary>();
  /** Approvals of every chat, as the host last listed them (authoritative; the open chat's own events only bridge the gap). */
  private backgroundApprovals = new Map<string, PresenceApprovalSummary>();
  /** When each outstanding approval was first seen, so "oldest" means the same across chats. */
  private readonly firstSeen = new Map<string, number>();
  private activity: SessionActivity = NO_SESSION_ACTIVITY;
  private notice: string | undefined;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private chatLabel: (sessionName: string) => string | undefined = () => undefined;
  /** Which approval is currently first and since when; drives the Crew arm delay. */
  private shown: { id: string; at: number } | null = null;
  private completionTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBroadcastAt = 0;
  private prefs: PresencePreferences | null = null;
  private avatarRevision = 0;
  private readonly sentAvatarRevision = new Map<number, number>();
  private targets: PresenceTargetProvider = () => [];
  /** The Flex Pilot run going on now (host-owned, from the controller's events). */
  private flexPilot: PilotPresence | null = null;

  /** Host-owned: what the Crew shows of the Flex Pilot run. */
  setFlexPilot(presence: PilotPresence | null): void {
    if (this.flexPilot?.status === presence?.status && this.flexPilot?.waiting === presence?.waiting) return;
    this.flexPilot = presence;
    this.broadcast();
  }

  /** Inject the renderers that should receive presence updates. */
  setTargetProvider(provider: PresenceTargetProvider): void {
    this.targets = provider;
  }

  private preferences(): PresencePreferences {
    return (this.prefs ??= this.readPreferences());
  }

  private readPreferences(): PresencePreferences {
    // `store.read()` avoids `snapshot()`, which also decrypts every provider credential.
    const prefs = desktopSettings.store.read().preferences;
    const configuredCharacter: CrewCharacterId = prefs.crewCharacterId ?? 'spark';
    return {
      configuredCharacter,
      followAgentMode: !!prefs.crewFollowAgentMode,
      announceChats: prefs.crewAnnounceChats !== false,
      avatarDataUrl: configuredCharacter === 'custom' ? loadManagedAvatarDataUrl(prefs.crewCustomAvatarPath) : undefined,
    };
  }

  /** Every approval waiting anywhere, with when it was first seen. */
  private approvalCandidates(): Array<PresenceApprovalSummary & { since: number }> {
    const now = Date.now();
    // The host's entry wins: it knows which chat the approval belongs to.
    const all = [...new Map([...this.pendingApprovals, ...this.backgroundApprovals]).values()];
    const live = new Set(all.map(item => item.id));
    for (const id of [...this.firstSeen.keys()]) if (!live.has(id)) this.firstSeen.delete(id);
    for (const item of all) if (!this.firstSeen.has(item.id)) this.firstSeen.set(item.id, now);
    return all.map(item => ({ ...item, since: this.firstSeen.get(item.id)! }));
  }

  /** The approval presence shows: the oldest one the Crew may answer, else the oldest (see `pickShownApproval`). */
  private currentApproval(): PresenceApprovalSummary | null {
    const { shown } = pickShownApproval(this.approvalCandidates());
    if (!shown) return null;
    const { since: _since, ...summary } = shown;
    return summary;
  }

  private moreApprovals(): number {
    return pickShownApproval(this.approvalCandidates()).others;
  }

  /** Re-stamp `shown` whenever a different approval becomes the first outstanding one. */
  private trackShownApproval(): void {
    const current = this.currentApproval();
    if (!current) this.shown = null;
    else if (this.shown?.id !== current.id) this.shown = { id: current.id, at: Date.now() };
  }

  /**
   * The approval presence surfaces currently show (the only one the Desktop Crew may answer), with
   * the time it became visible. Returns a copy so callers cannot mutate bus state.
   */
  shownApproval(): ShownApproval | null {
    const current = this.currentApproval();
    if (!current || this.shown?.id !== current.id) return null;
    return { approval: { ...current }, shownAt: this.shown.at };
  }

  /** Chats by state. A chat waiting counts once, whether it is the open one or in the background. */
  private chatCounts(): PresenceChatCounts {
    const waiting = new Set(this.activity.waiting.map(item => item.sessionName));
    // An approval without a chat label belongs to the open chat (the host labels every other chat's).
    if (this.approvalCandidates().some(item => !item.chat)) waiting.add(this.state.sessionName);
    return { running: this.activity.running.length, waiting: waiting.size, finished: this.activity.finished.length };
  }

  /** How the Crew names a chat in a notice or an approval (the host supplies the titles). */
  setChatLabeler(labeler: (sessionName: string) => string | undefined): void {
    this.chatLabel = labeler;
  }

  /**
   * The host's view of the other chats: who works, who waits and what they wait for, who finished.
   * Their approvals join the open chat's, and what changed since last time may become a short
   * notice (not during a call, where the call voice says it, and only if the Crew setting is on).
   */
  setChatActivity(
    activity: SessionActivity,
    approvals: ReadonlyArray<{ sessionName: string; id: string; type: string; details: string }>,
    openSession: string | undefined
  ): void {
    const previous = this.activity;
    this.activity = activity;
    // The host's list is the truth about who waits for what: an approval the open chat showed earlier
    // but no longer holds (the chat was left, or it was answered elsewhere) is dropped here.
    const known = new Set(approvals.map(item => item.id));
    for (const id of [...this.pendingApprovals.keys()]) if (!known.has(id)) this.pendingApprovals.delete(id);
    this.backgroundApprovals = new Map(approvals.map(item => {
      const summary: PresenceApprovalSummary = summarizeApproval({ id: item.id, type: item.type, details: item.details });
      // Only an approval of another chat needs to say which chat it is in.
      if (item.sessionName !== openSession) summary.chat = this.chatLabel(item.sessionName) ?? 'Another chat';
      return [summary.id, summary] as const;
    }));
    if (this.preferences().announceChats && !this.state.callActive) {
      const text = announcementText(
        announcementsBetween(previous, activity, openSession ?? this.state.sessionName),
        name => this.chatLabel(name) ?? 'Another chat'
      );
      if (text) this.showNotice(text);
    }
    this.trackShownApproval();
    this.broadcast();
  }

  private showNotice(text: string): void {
    this.notice = text;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      this.notice = undefined;
      this.noticeTimer = null;
      this.broadcast();
    }, NOTICE_MS);
  }

  /** Full snapshot (including the avatar) for request/response callers. */
  snapshot(): VoicePresenceSnapshot {
    const prefs = this.preferences();
    const crewCharacterId: CrewCharacterId =
      prefs.followAgentMode && prefs.configuredCharacter !== 'custom'
        ? crewCharacterForMode(this.state.activeMode)
        : prefs.configuredCharacter;
    const pendingApproval = this.currentApproval();
    const chats = this.chatCounts();

    const mood = derivePresenceMood({
      callActive: this.state.callActive,
      callPhase: this.state.callPhase,
      dictating: this.state.dictating,
      agentProcessing: this.state.agentProcessing,
      hasPendingApproval: !!pendingApproval,
      activeToolLabel: this.state.activeToolLabel,
      recentCompletion: this.state.recentCompletion,
      hasError: this.state.hasError,
      pilotWorking: !!this.flexPilot,
      pilotWaiting: !!this.flexPilot?.waiting,
    });

    // A Flex Pilot question is answered in the app, so it outranks a call's own status.
    const statusText = pendingApproval
      ? 'Needs your approval'
      : this.flexPilot?.waiting
        ? this.flexPilot.status
      : this.state.callActive
        ? this.state.callStatusText
        : this.state.dictating
          ? 'Listening…'
          : this.flexPilot
            ? this.flexPilot.status
          : this.state.activeToolLabel
            ? this.state.activeToolLabel
            : this.state.agentProcessing
              ? 'Thinking…'
              : this.state.recentCompletion
                ? 'Done'
                : 'Ready';

    return {
      mood,
      statusText,
      callActive: this.state.callActive,
      callPhase: this.state.callPhase,
      micMuted: this.state.micMuted,
      cameraEnabled: this.state.cameraEnabled,
      screenShareEnabled: this.state.screenShareEnabled,
      inputLevel: this.state.inputLevel,
      outputLevel: this.state.outputLevel,
      activeMode: this.state.activeMode,
      sessionName: this.state.sessionName,
      modelLabel: this.state.modelLabel,
      crewCharacterId,
      crewCustomAvatarDataUrl: crewCharacterId === 'custom' ? prefs.avatarDataUrl : undefined,
      pendingApproval,
      moreApprovals: this.moreApprovals(),
      chats,
      flexPilot: this.flexPilot && { status: this.flexPilot.status, waiting: this.flexPilot.waiting },
      notice: this.notice,
      lastReplyPreview: this.state.lastReplyPreview,
      crewVisible: this.state.crewVisible,
      updatedAt: Date.now(),
    };
  }

  /** Coalesce bursts (audio levels, tool events) into at most one send per interval, with a trailing send. */
  private broadcast(): void {
    if (this.broadcastTimer) return;
    const wait = Math.max(0, this.lastBroadcastAt + MIN_BROADCAST_INTERVAL_MS - Date.now());
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.lastBroadcastAt = Date.now();
      this.flush();
    }, wait);
  }

  private flush(): void {
    const { crewCustomAvatarDataUrl, ...base } = this.snapshot();
    for (const contents of this.targets()) {
      if (!contents || contents.isDestroyed()) continue;
      let wire: VoicePresenceWire = base;
      if (this.sentAvatarRevision.get(contents.id) !== this.avatarRevision) {
        wire = { ...base, avatarChanged: true, crewCustomAvatarDataUrl };
        this.sentAvatarRevision.set(contents.id, this.avatarRevision);
        contents.once('destroyed', () => this.sentAvatarRevision.delete(contents.id));
      }
      contents.send('voice:presence-update', wire);
    }
  }

  /** Apply validated call telemetry from a renderer (see `sanitizePresencePatch`). */
  updateVoice(rawPatch: unknown): void {
    const patch = sanitizePresencePatch(rawPatch);
    Object.assign(this.state, patch);
    if (!this.state.callActive) {
      this.state.callPhase = 'idle';
      this.state.outputLevel = 0;
      if (!this.state.dictating) this.state.inputLevel = 0;
    }
    this.broadcast();
  }

  /** Host-owned: reflect whether the Desktop Crew window is shown. */
  setCrewVisible(visible: boolean): void {
    if (this.state.crewVisible === visible) return;
    this.state.crewVisible = visible;
    this.broadcast();
  }

  /** Sync agent lifecycle events emitted from agentHost without coupling to renderer state. */
  onAgentEvent(channel: string, payload: unknown): void {
    const data = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    switch (channel) {
      case 'agent:state': {
        const mode = typeof data.agentMode === 'string' ? (data.agentMode as AgentMode) : this.state.activeMode;
        const sessionName = typeof data.sessionName === 'string' ? data.sessionName : this.state.sessionName;
        const model = typeof data.model === 'string' ? shortModelLabel(data.model) : this.state.modelLabel;
        const processing = typeof data.processing === 'boolean' ? data.processing : this.state.agentProcessing;
        this.state.activeMode = mode;
        this.state.sessionName = sessionName;
        this.state.modelLabel = model;
        this.state.agentProcessing = processing;
        if (!processing) {
          this.state.activeToolLabel = null;
        }
        this.broadcast();
        break;
      }
      case 'agent:turn-start':
        this.clearCompletionTimer();
        this.state.agentProcessing = true;
        this.state.recentCompletion = false;
        this.state.hasError = false;
        this.broadcast();
        break;
      case 'agent:tool-start': {
        const action = typeof data.action === 'string' ? data.action : 'Working';
        const target = typeof data.target === 'string' && data.target ? ` ${data.target}` : '';
        this.state.activeToolLabel = `${action}${target}`.slice(0, 64);
        this.broadcast();
        break;
      }
      case 'agent:tool-end':
        this.state.activeToolLabel = null;
        this.broadcast();
        break;
      case 'agent:approval-needed': {
        const summary = summarizeApproval(data);
        this.pendingApprovals.set(summary.id, summary);
        this.trackShownApproval();
        this.broadcast();
        break;
      }
      case 'agent:append-message':
        if (data.role === 'assistant' && typeof data.content === 'string' && data.content.trim()) {
          this.state.lastReplyPreview = data.content.trim().slice(0, 180);
          this.broadcast();
        }
        break;
      case 'agent:error':
        this.state.hasError = true;
        this.state.agentProcessing = false;
        this.state.activeToolLabel = null;
        this.pendingApprovals.clear();
        this.trackShownApproval();
        this.broadcast();
        break;
      case 'agent:turn-end':
        this.state.agentProcessing = false;
        this.state.activeToolLabel = null;
        this.pendingApprovals.clear();
        this.trackShownApproval();
        if (!this.state.hasError) {
          this.state.recentCompletion = true;
          this.clearCompletionTimer();
          this.completionTimer = setTimeout(() => {
            this.state.recentCompletion = false;
            this.broadcast();
          }, 3500);
        }
        this.broadcast();
        break;
      default:
        break;
    }
  }

  /** Remove one resolved approval; the next outstanding approval (if any) is shown instead. */
  clearPendingApproval(id: string): void {
    const removed = this.pendingApprovals.delete(id) || this.backgroundApprovals.delete(id);
    if (!removed) return;
    this.trackShownApproval();
    this.broadcast();
  }

  /** Re-read preference-derived fields (character, avatar) after settings were saved. */
  notifySettingsChanged(): void {
    const previousAvatar = this.prefs?.avatarDataUrl;
    this.prefs = this.readPreferences();
    if (this.prefs.avatarDataUrl !== previousAvatar) this.avatarRevision += 1;
    this.broadcast();
  }

  private clearCompletionTimer(): void {
    if (this.completionTimer) {
      clearTimeout(this.completionTimer);
      this.completionTimer = null;
    }
  }
}

export const voicePresenceBus = new VoicePresenceBus();
