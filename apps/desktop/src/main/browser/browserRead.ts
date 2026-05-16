import { DataHubOperationError } from '@flexcrew/core/services/datahub/operationErrors.js';
import type { WebContents } from 'electron';

/** Retry only read operations after a same-URL document replacement; never replay a click or submission. */
export async function recoverBrowserRead<T>(
  contents: Pick<WebContents, 'getURL'>,
  check: () => void,
  settle: () => Promise<void>,
  read: () => Promise<T>
): Promise<T> {
  const url = contents.getURL();
  check();
  try {
    const result = await read();
    check();
    if (contents.getURL() !== url)
      throw new DataHubOperationError(
        'PAGE_CHANGED',
        'Page changed during extraction. Inspect a fresh snapshot before retrying.'
      );
    return result;
  } catch (error) {
    if (!/context|document.*destroy|frame.*detach|DOM inspection failed/i.test(String(error)))
      throw error;
    await settle();
    check();
    if (contents.getURL() !== url)
      throw new DataHubOperationError(
        'PAGE_CHANGED',
        'Page changed during extraction. Inspect a fresh snapshot before retrying.'
      );
    const result = await read();
    check();
    return result;
  }
}
