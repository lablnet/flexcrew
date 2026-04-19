export interface PendingApproval {
  type: string;
  details: string;
  resolve: (res: [boolean, string, boolean]) => void;
}