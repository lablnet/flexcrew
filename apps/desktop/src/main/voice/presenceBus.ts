import { BrowserWindow } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  crewCharacterForMode,
  derivePresenceMood,
  shortModelLabel,
  type CrewCharacterId,
  type PresenceApprovalSummary,
  type VoiceCallPhase,
  type VoicePresenceSnapshot,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { desktopSettings } from '../settings/settingsService.js';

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
  pendingApproval: PresenceApprovalSummary | null;
  activeMode: AgentMode;
  sessionName: string;
  modelLabel: string;
  lastReplyPreview?: string;
  recentCompletion: boolean;
  hasError: boolean;
}

const MAX_AVATAR_BYTES = 1_500_000;

function loadCustomAvatarDataUrl(filePath: string): string | undefined {
  if (!filePath?.trim()) return undefined;
  try {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) return undefined;
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || stat.size > MAX_AVATAR_BYTES) return undefined;
    const ext = path.extname(resolved).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : ext === '.svg'
              ? 'image/svg+xml'
              : 'image/jpeg';
    const b64 = fs.readFileSync(resolved).toString('base64');
    return `data:${mime};base64,${b64}`;
  } catch {
    return undefined;
  }
}

/**
 * Single host-side presence bus synchronizing agent turns, tool activity, approvals,
 * and live voice/audio levels across both the main FlexCrew window and the floating Desktop Crew window.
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
    pendingApproval: null,
    activeMode: 'cowork',
    sessionName: 'default',
    modelLabel: '',
    recentCompletion: false,
    hasError: false,
  };

  private completionTimer: ReturnType<typeof setTimeout> | null = null;
  private cachedAvatarPath = '';
  private cachedAvatarDataUrl: string | undefined;

  snapshot(): VoicePresenceSnapshot {
    const prefs = desktopSettings.snapshot().preferences;
    const configuredId: CrewCharacterId = prefs.crewCharacterId ?? 'spark';
    const crewCharacterId: CrewCharacterId =
      prefs.crewFollowAgentMode && configuredId !== 'custom'
        ? crewCharacterForMode(this.state.activeMode)
        : configuredId;
    const avatarPath = prefs.crewCustomAvatarPath ?? '';
    if (avatarPath !== this.cachedAvatarPath) {
      this.cachedAvatarPath = avatarPath;
      this.cachedAvatarDataUrl = loadCustomAvatarDataUrl(avatarPath);
    }

    const mood = derivePresenceMood({
      callActive: this.state.callActive,
      callPhase: this.state.callPhase,
      dictating: this.state.dictating,
      agentProcessing: this.state.agentProcessing,
      hasPendingApproval: !!this.state.pendingApproval,
      activeToolLabel: this.state.activeToolLabel,
      recentCompletion: this.state.recentCompletion,
      hasError: this.state.hasError,
    });

    const statusText = this.state.pendingApproval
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
      crewCustomAvatarDataUrl: crewCharacterId === 'custom' ? this.cachedAvatarDataUrl : undefined,
      pendingApproval: this.state.pendingApproval,
      lastReplyPreview: this.state.lastReplyPreview,
      updatedAt: Date.now(),
    };
  }

  private broadcast(): void {
    const snap = this.snapshot();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('voice:presence-update', snap);
      }
    }
  }

  /** Update voice call & audio telemetry from the main renderer. */
  updateVoice(patch: Partial<Pick<
    InternalPresenceState,
    | 'callActive'
    | 'callPhase'
    | 'callStatusText'
    | 'dictating'
    | 'micMuted'
    | 'cameraEnabled'
    | 'screenShareEnabled'
    | 'inputLevel'
    | 'outputLevel'
    | 'hasError'
  >>): void {
    Object.assign(this.state, patch);
    if (!this.state.callActive) {
      this.state.callPhase = 'idle';
      this.state.outputLevel = 0;
      if (!this.state.dictating) this.state.inputLevel = 0;
    }
    this.broadcast();
  }

  /** Sync agent lifecycle events emitted from agentHost without coupling to renderer state. */
  onAgentEvent(channel: string, payload: unknown): void {
    const data = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    switch (channel) {
      case 'agent:state': {
        const mode = (data.agentMode as AgentMode | undefined) ?? this.state.activeMode;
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
      case 'agent:approval-needed':
        this.state.pendingApproval = {
          id: String(data.id ?? ''),
          type: String(data.type ?? 'approval'),
          details: String(data.details ?? 'Action needs your confirmation'),
        };
        this.broadcast();
        break;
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
        this.state.pendingApproval = null;
        this.broadcast();
        break;
      case 'agent:turn-end':
        this.state.agentProcessing = false;
        this.state.activeToolLabel = null;
        this.state.pendingApproval = null;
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

  clearPendingApproval(): void {
    if (!this.state.pendingApproval) return;
    this.state.pendingApproval = null;
    this.broadcast();
  }

  notifySettingsChanged(): void {
    this.cachedAvatarPath = '';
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
