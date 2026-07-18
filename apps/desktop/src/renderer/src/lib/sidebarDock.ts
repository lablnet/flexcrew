/** What the side panels need to hand panes over to the dock beside the chat. All optional: no dock, no buttons. */
export interface SidebarDockProps {
  /** The browser is a pane in the dock, so the side panel does not draw it as well. */
  browserDocked?: boolean;
  onDockBrowser?: () => void;
  /** Close the docked browser (the page keeps working). */
  onCloseDockedBrowser?: () => void;
  onDockPlan?: () => void;
  onDockTasks?: () => void;
}
