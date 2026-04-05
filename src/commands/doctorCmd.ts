import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { formatDoctorReport } from '../services/doctor.js';

export class DoctorCommand extends Command {
  name = 'doctor';
  help = 'Diagnose install, credentials, and tool availability.';

  async execute(ctx: CommandContext): Promise<string> {
    return formatDoctorReport(ctx.agent.config.projectRoot, ctx.agent.config.model);
  }
}