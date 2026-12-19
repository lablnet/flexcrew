/**
 * A program's side of the local connection (the command line and the MCP server): read the
 * endpoint the app wrote, send one request with its token, read one answer.
 */

import * as net from 'node:net';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { PILOT_NAME } from '../product.js';
import { readEndpoint } from './remoteEndpoint.js';
import { REMOTE_LIMITS, type RemoteRequest, type RemoteResponse } from './remoteProtocol.js';

/** FlexCrew is not running, or other programs may not use Flex Pilot. */
export class RemotePilotUnavailableError extends Error {
  readonly code = 'flex_pilot_unavailable';
}

export const UNAVAILABLE_MESSAGE =
  `FlexCrew is not running, or "Let other programs use ${PILOT_NAME}" is off in FlexCrew's Settings › ${PILOT_NAME}.`;

export interface RemoteCallOptions {
  home?: string;
  /** How long to wait for the answer; a `wait` request adds its own time. */
  timeoutMs?: number;
}

/** Send `request` and return the answer's value; an answer with an error throws it. */
export async function callRemotePilot(request: RemoteRequest, options: RemoteCallOptions = {}): Promise<unknown> {
  const endpoint = readEndpoint(options.home ?? getFlexCrewHome());
  if (!endpoint) throw new RemotePilotUnavailableError(UNAVAILABLE_MESSAGE);
  const timeoutMs = (options.timeoutMs ?? 15_000) + (request.op === 'wait' ? request.timeoutMs : 0);
  const response = await exchange(endpoint.path, `${JSON.stringify({ ...request, token: endpoint.token })}\n`, timeoutMs);
  if (!response.ok) throw new Error(response.error === 'unauthorized' ? UNAVAILABLE_MESSAGE : response.error);
  return response.value;
}

function exchange(where: string, line: string, timeoutMs: number): Promise<RemoteResponse> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(where);
    let buffer = '';
    let settled = false;
    const finish = (error: Error | null, response?: RemoteResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(response!);
    };
    const timer = setTimeout(() => finish(new Error(`${PILOT_NAME} did not answer in time`)), timeoutMs);
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(line));
    socket.on('error', (error: NodeJS.ErrnoException) =>
      finish(error.code === 'ENOENT' || error.code === 'ECONNREFUSED' ? new RemotePilotUnavailableError(UNAVAILABLE_MESSAGE) : error));
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > REMOTE_LIMITS.lineBytes) return finish(new Error('the answer was too long'));
      const end = buffer.indexOf('\n');
      if (end < 0) return;
      try {
        finish(null, JSON.parse(buffer.slice(0, end)) as RemoteResponse);
      } catch {
        finish(new Error('the answer could not be read'));
      }
    });
    socket.on('end', () => finish(new Error(`${PILOT_NAME} closed the connection`)));
  });
}
