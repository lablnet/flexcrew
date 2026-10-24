import { QAResolvers } from '../../types/qa.js';
import { currentAgentScope } from '../../agent/scope.js';

let _qaHandler: QAResolvers | null = null;

export function setQAHandler(handler: QAResolvers | null): void {
  _qaHandler = handler;
}

/** The question handler of the current chat (`AgentScope`), else the process-wide one. */
export function getQAHandler(): QAResolvers | null {
  const scoped = currentAgentScope()?.qaHandler;
  return scoped !== undefined ? scoped : _qaHandler;
}