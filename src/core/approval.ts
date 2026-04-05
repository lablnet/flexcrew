import { ApprovalHandler, ApprovalType } from '../types/core.js';

let _handler: ApprovalHandler | null = null;

export function setGlobalApprovalHandler(handler: ApprovalHandler): void {
  _handler = handler;
}

export async function requestApproval(type: ApprovalType, details: string): Promise<[boolean, string]> {
  if (!_handler) {
    return [true, 'auto-approved'];
  }
  
  try {
    const [approved, message, autoApprove] = await _handler(type, details);
    return [approved, message];
  } catch (e: any) {
    return [false, `Approval check error: ${e.message || e}`];
  }
}
