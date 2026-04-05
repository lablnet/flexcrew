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
import { CompactCommand } from './compact.js';
import { ResumeCommand } from './resume.js';
import { InitCommand } from './init.js';
import { RewindCommand } from './rewind.js';
import { PermissionsCommand } from './permissions.js';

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
  new CompactCommand(),
  new ResumeCommand(),
  new InitCommand(),
  new RewindCommand(),
  new PermissionsCommand(),
];