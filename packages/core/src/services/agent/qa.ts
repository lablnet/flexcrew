import { QAResolvers } from '../../types/qa.js';

let _qaHandler: QAResolvers | null = null;

export function setQAHandler(handler: QAResolvers): void {
  _qaHandler = handler;
}

export function getQAHandler(): QAResolvers | null {
  return _qaHandler;
}