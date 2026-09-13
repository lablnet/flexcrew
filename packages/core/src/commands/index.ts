import { AutoLogCommand } from './autoLog.js';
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
import { BtwCommand } from './btw.js';
import { DiffCommand } from './diff.js';
import { CodeReviewCommand } from './codeReview.js';
import { BatchCommand } from './batch.js';
import { StatusCommand } from './status.js';
import { ExportCommand } from './export.js';
import { HooksCommand } from './hooks.js';
import { SkillsCommand } from './skills.js';
import { ConfigCommand } from './config.js';
import { ReviewCommand } from './review.js';
import { PluginsCommand } from './plugins.js';
import { EffortCommand } from './effort.js';
import { SubagentCommand } from './subagent.js';
import { CoworkCommand } from './cowork.js';
import { ScheduleCommand } from './schedule.js';
import { ModeCommand } from './mode.js';
import { ReloadPluginsCommand } from './reloadPlugins.js';
import { ReloadMcpCommand } from './reloadMcp.js';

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
  new BtwCommand(),
  new DiffCommand(),
  new CodeReviewCommand(),
  new BatchCommand(),
  new StatusCommand(),
  new ExportCommand(),
  new HooksCommand(),
  new SkillsCommand(),
  new ConfigCommand(),
  new ReviewCommand(),
  new AutoLogCommand(),
  new PluginsCommand(),
  new EffortCommand(),
  new SubagentCommand(),
  new CoworkCommand(),
  new ScheduleCommand(),
  new ModeCommand(),
  new ReloadPluginsCommand(),
  new ReloadMcpCommand(),
];
