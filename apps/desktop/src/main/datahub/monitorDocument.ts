import { monitorStyles } from './monitor/styles.js';
import { monitorHeader } from './monitor/header.js';
import { monitorContent } from './monitor/content.js';

export { MONITOR_HEADER_HEIGHT } from './monitor/constants.js';

/** Local monitor UI; website content stays inside its separate sandboxed native view. */
export const monitorDocument = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>DataHub browser monitor</title>
    <style>${monitorStyles}</style>
  </head>
  <body data-phase="idle">
    ${monitorHeader}
    ${monitorContent}
  </body>
</html>`;
