import { z } from 'zod';
import { CoreTool } from '../base.js';

const projectTreeSchema = z.object({
  max_depth: z.number().optional().describe('Maximum folder depth to display, defaults to 2')
});

export class ProjectTreeTool extends CoreTool<typeof projectTreeSchema> {
  name = 'project_tree';
  description = 'Return a directory tree of the project (useful for orientation).';
  schema = projectTreeSchema;

  async _call({ max_depth = 2 }: z.infer<typeof projectTreeSchema>): Promise<string> {
    return this.workspace.tree(max_depth);
  }
}
