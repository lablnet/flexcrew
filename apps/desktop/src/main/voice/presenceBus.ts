import type { WebContents } from 'electron';
import { crewCharacterForMode, type CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import {
  derivePresenceMood,
  shortModelLabel,
  type PresenceApprovalSummary,
  type VoiceCallPhase,
  type VoicePresenceSnapshot,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { VoicePresenceWire } from '../../shared/types/voice.js';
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
}

/** Renderers that receive presence broadcasts (primary window + Desktop Crew). */
export type PresenceTargetProvider = () => Array<WebContents | null | undefined>;

/** At most ~15 broadcasts per second; bursts collapse into one trailing send. */
const MIN_BROADCAST_INTERVAL_MS = 66;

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

  /** Outstanding approvals in arrival order; the first one is shown. */
  private readonly pendingApprovals = new Map<string, PresenceApprovalSummary>();
  /** Which approval is currently first and since when; drives the Crew arm delay. */
  private shown: { id: string; at: number } | null = null;
  private completionTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBroadcastAt = 0;
  private prefs: PresencePreferences | null = null;
  private avatarRevision = 0;
  private readonly sentAvatarRevision = new Map<number, number>();
  private targets: PresenceTargetProvider = () => [];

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
      avatarDataUrl: configuredCharacter === 'custom' ? loadManagedAvatarDataUrl(prefs.crewCustomAvatarPath) : undefined,
    };
  }

  private currentApproval(): PresenceApprovalSummary | null {
    const first = this.pendingApprovals.values().next();
    return first.done ? null : first.value;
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

  /** Full snapshot (including the avatar) for request/response callers. */
  snapshot(): VoicePresenceSnapshot {
    const prefs = this.preferences();
    const crewCharacterId: CrewCharacterId =
      prefs.followAgentMode && prefs.configuredCharacter !== 'custom'
        ? crewCharacterForMode(this.state.activeMode)
        : prefs.configuredCharacter;
    const pendingApproval = this.currentApproval();

    const mood = derivePresenceMood({
      callActive: this.state.callActive,
      callPhase: this.state.callPhase,
      dictating: this.state.dictating,
      agentProcessing: this.state.agentProcessing,
      hasPendingApproval: !!pendingApproval,
      activeToolLabel: this.state.activeToolLabel,
      recentCompletion: this.state.recentCompletion,
      hasError: this.state.hasError,
    });

    const statusText = pendingApproval
      ? 'Needs your approval'
      : this.state.callActive
        ? this.state.callStatusText
        : this.state.dictating
          ? 'Listening…'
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
    if (!this.pendingApprovals.delete(id)) return;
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
