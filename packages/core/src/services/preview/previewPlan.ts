import { localQuoteShell, quoteFor, type QuoteShell } from '../../utils/shellQuote.js';
import type { LaunchConfiguration } from './launchConfig.js';

/** Exactly what will be started; shown to the user for approval and then run unchanged. */
export interface PreviewPlan {
  name: string;
  /** The command line, with `{port}` filled in and every part quoted. */
  command: string;
  cwd: string;
  port: number;
  /** True when FlexCrew chose the port (configured `auto`, or the configured port was taken). */
  portChosen: boolean;
  /** Variables from launch.json plus `PORT`. */
  env: Record<string, string>;
  url: string;
  autoVerify: boolean;
}

const fill = (value: string, port: number) => value.split('{port}').join(String(port));

/** Pure: turn a configuration and a decided port into the plan. */
export function buildPreviewPlan(config: LaunchConfiguration, cwd: string, port: number, portChosen: boolean, shell: QuoteShell = localQuoteShell()): PreviewPlan {
  return {
    name: config.name,
    command: [config.command, ...config.args.map(arg => fill(arg, port))].map(part => quoteFor(shell, part)).join(' '),
    cwd,
    port,
    portChosen,
    env: { ...Object.fromEntries(Object.entries(config.env).map(([key, value]) => [key, fill(value, port)])), PORT: String(port) },
    url: fill(config.url, port),
    autoVerify: config.autoVerify,
  };
}

/** What the user is shown before a dev server starts. */
export function describePreviewPlan(plan: PreviewPlan, file: string, machine?: string): string {
  const env = Object.entries(plan.env).map(([key, value]) => `${key}=${value}`).join('\n  ');
  return [
    `Start the dev server "${plan.name}" from ${file}`,
    ...(machine ? [`Runs on: ${machine} (not this computer); its port ${plan.port} is forwarded to localhost:${plan.port}`] : []),
    `Command: ${plan.command}`,
    `Folder: ${plan.cwd}`,
    `Port: ${plan.port}${plan.portChosen ? ' (chosen by FlexCrew, passed as PORT)' : ''}`,
    `Page: ${plan.url}`,
    `Environment:\n  ${env}`,
    'It keeps running until you stop it, the chat is closed or FlexCrew quits.',
  ].join('\n');
}
