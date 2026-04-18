import { z } from 'zod';
import { CoreTool } from '../base.js';
import { waitForPort as pollPort } from '../../utils/waitForPort.js';

const waitForPortSchema = z.object({
  port: z.number().int().min(1).max(65535).describe('TCP port to wait for'),
  host: z.string().optional().describe('Host to connect to, defaults to 127.0.0.1'),
  timeout_seconds: z.number().optional().describe('Max wait time in seconds, defaults to 30'),
});

export class WaitForPortTool extends CoreTool<typeof waitForPortSchema> {
  name = 'wait_for_port';
  description =
    'Poll a TCP host:port until it accepts connections or a timeout is reached. ' +
    'Use after start_background_task to confirm a dev server is ready.';
  schema = waitForPortSchema;

  async _call({
    port,
    host = '127.0.0.1',
    timeout_seconds = 30,
  }: z.infer<typeof waitForPortSchema>): Promise<string> {
    const { ready, elapsedMs } = await pollPort(host, port, timeout_seconds * 1000);
    const elapsed = (elapsedMs / 1000).toFixed(1);
    if (ready) {
      return `[OK] ${host}:${port} is accepting connections (ready after ${elapsed}s)`;
    }
    return `[TIMEOUT] ${host}:${port} did not become ready within ${timeout_seconds}s`;
  }
}