import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { validateDesignDocument, formatDesignIssues } from '../../services/design/designValidator.js';
import { VALIDATE_DESIGN_TOOL_DESCRIPTION } from '../../prompts/tools/design/validateDesign.js';

const schema = z.object({});

export class ValidateDesignTool extends CoreTool<typeof schema> {
  name = 'validate_design';
  description = VALIDATE_DESIGN_TOOL_DESCRIPTION;
  schema = schema;

  async _call(): Promise<string> {
    const doc = DesignCanvasStore.load();
    const issues = validateDesignDocument(doc);
    return formatDesignIssues(issues);
  }
}
