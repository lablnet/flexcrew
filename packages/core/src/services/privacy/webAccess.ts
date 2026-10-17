import * as http from 'node:http';
import * as https from 'node:https';
import { withPrivateWebNetwork } from './boundary/context.js';
import { privacyConfiguration, privateModeNetworkNotice } from './runtime.js';

/**
 * Run an internet-reaching tool under private mode's rules: refused with an explanation unless the
 * user allowed web tools, and then permitted to connect for the length of the call only. Outside
 * private mode it just runs.
 *
 * @param capability What the tool does, for the message ("Web search")
 * @param work The tool's request, returning the text the model sees
 */
export async function withPrivateWebAccess(capability: string, work: () => Promise<string>): Promise<string> {
  const notice = privateModeNetworkNotice(capability);
  if (notice) return notice;
  if (!privacyConfiguration().privateMode) return work();
  return withPrivateWebNetwork(async () => {
    try {
      return await work();
    } finally {
      // Clear keep-alive pools so sockets opened during the web tool call cannot be reused outside it.
      http.globalAgent.destroy();
      https.globalAgent.destroy();
    }
  });
}
