import { StructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { Workspace } from '../workspace/Workspace.js';
import { getScopedParentAgentContext } from '../agent/parentContext.js';
import { currentAgentScope } from '../agent/scope.js';

export abstract class CoreTool<
  S extends z.ZodObject<any> = z.ZodObject<any>,
> extends StructuredTool<S> {
  abstract name: string;
  abstract description: string;
  abstract schema: S;

  protected static _workspace: Workspace | null = null;

  static setWorkspace(ws: Workspace): void {
    CoreTool._workspace = ws;
  }

  static get workspace(): Workspace {
    if (!CoreTool._workspace) {
      throw new Error('Workspace not configured for tools. Call CoreTool.setWorkspace() first.');
    }
    return CoreTool._workspace;
  }

  /** The calling agent's workspace, else the chat's (`AgentScope`), else the process-wide one. */
  protected get workspace(): Workspace {
    return getScopedParentAgentContext()?.agent.workspace ?? currentAgentScope()?.workspace ?? CoreTool.workspace;
  }

  constructor() {
    super();
  }
}
