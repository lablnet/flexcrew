import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';

/** What the chat header shows about the virtual machine: nothing, or one badge. */
export interface VmBadge {
  label: string;
  /** Hover text: what does not work without the VM, then the provider's own message. */
  title: string;
}

/**
 * Tool results that say a command or skill script could not run because the VM is not ready.
 * They come from core: `Tier: vm-unavailable` (`formatCommandResult`) and the skill runner's refusal.
 */
const VM_REFUSALS = ['Tier: vm-unavailable', 'require a verified native VM bridge', 'Dependency preflight requires an available VM'];

/** Whether something in this chat already tried to use the VM and was turned away. */
export function chatNeededVm(messages: readonly Pick<ChatMessage, 'role' | 'content'>[]): boolean {
  return messages.some(message => message.role === 'tool' && VM_REFUSALS.some(marker => message.content.includes(marker)));
}

/**
 * The header badge. Cowork runs its commands in the VM, so an offline VM matters there at once.
 * Other modes use it only for skill scripts, so they show the badge only after one was refused.
 */
export function vmBadge(mode: AgentMode | undefined, vm: { ready: boolean; message: string }, neededInChat: boolean): VmBadge | null {
  if (vm.ready) return null;
  const cowork = mode === 'cowork';
  if (!cowork && !neededInChat) return null;
  const effect = cowork
    ? 'Cowork runs commands and skill scripts in a virtual machine, so they cannot run until it is set up.'
    : 'A skill script in this chat needed the virtual machine, which is not set up.';
  return { label: 'VM offline', title: `${effect}\n${vm.message}\nOpen virtual machine settings` };
}
