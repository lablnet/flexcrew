export type ApprovalType = 'shell' | 'file_write' | 'file_edit' | 'file_delete' | 'dir_create' | 'path_move';

export type ApprovalChoice = 'once' | 'always' | 'deny';

export type ApprovalHandler = (
  type: ApprovalType,
  details: string
) => Promise<[boolean, string, boolean]>; // Returns [approved, message, autoApproveFuture]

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
