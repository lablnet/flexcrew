/** A problem the agent can act on (wrong argument, app not running, limit reached). */
export class AppControlError extends Error {}

/** The element reference no longer points at the page the agent last looked at. */
export class StaleRefError extends AppControlError {}
