/** Present actionable feedback instead of Electron wrappers or old-backend schema dumps. */
export function dataHubErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (
    (message.includes('invalid_value') && message.includes('"action"')) ||
    /No handler registered.*datahub:browser-tab|dataHubBrowserTab is not a function/.test(message)
  )
    return 'The desktop browser is running an older build. Restart the Electron app, then try again. Your saved data is unchanged.';
  return message
    .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
    .replace(/^Error:\s*/, '');
}
