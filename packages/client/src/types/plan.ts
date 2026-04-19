export interface PlanState {
  text: string;
  onApprove: () => void;
  onComment: (comment: string) => void;
  onQuit: () => void;
}