import { StructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { Workspace } from '../workspace/Workspace.js';

export abstract class CoreTool<S extends z.ZodObject<any> = z.ZodObject<any>> extends StructuredTool<S> {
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

  protected get workspace(): Workspace {
    return CoreTool.workspace;
  }

  constructor() {
    super();
  }
}
