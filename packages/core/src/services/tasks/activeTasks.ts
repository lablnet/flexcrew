import { BackgroundTask } from '../../types/task.js';

export const activeTasks = new Map<string, BackgroundTask>();

/**
 * Ids of running tasks whose end something is watching (a child process handle, or the recovery
 * poll after a restart). Their status is changed only by that watcher, which also tells the chat;
 * a list that marked them stopped first would make the watcher think someone stopped them.
 */
export const watchedTasks = new Set<string>();
