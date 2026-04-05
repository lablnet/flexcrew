import { HelpCommand } from './help.js';
import { ContextCommand } from './context.js';
import { FilesCommand } from './files.js';
import { LoadCommand } from './load.js';
import { DetachCommand } from './detach.js';
import { SummaryCommand } from './summary.js';
import { ClearCommand } from './clear.js';
import { ModelCommand } from './model.js';
import { PlanCommand } from './plan.js';
import { SkillifyCommand } from './skillify.js';

export const BUILTIN_COMMANDS = [
  new HelpCommand(),
  new ContextCommand(),
  new FilesCommand(),
  new LoadCommand(),
  new DetachCommand(),
  new SummaryCommand(),
  new ClearCommand(),
  new ModelCommand(),
  new PlanCommand(),
  new SkillifyCommand(),
];