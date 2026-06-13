import * as path from 'node:path';
import type { SkillMeta } from '../../types/skill.js';
import type { SkillDiagnosticEntry, SkillDiagnosticReport, SkillDiagnosticCheck, SkillDiagnosticStatus } from '../../types/skillDiagnostics.js';
import type { CommandResult } from '../../types/execution.js';
import { getSkillAccess } from './SkillAccess.js';
import { listSkillResources, skillRootDir } from './SkillResources.js';
import { readScriptDependencies, type ScriptDependencies } from './SkillDependencies.js';
import { buildSkillDiagnosticProbe, parseSkillDiagnosticProbe, type SkillProbeResult } from './SkillDiagnosticProbe.js';
import { getSkillVmDiagnosticStatus, runSkillInVm, withSkillVmDiagnostics } from './SkillVmExecutor.js';
import type { SkillRegistry } from './SkillRegistry.js';

const interpreters: Record<string, string> = { '.py': 'python3', '.js': 'node', '.mjs': 'node', '.sh': 'sh' };

export interface SkillDiagnosticContext {
  role: string;
  tools?: { allowedTools?: string[]; disallowedTools?: string[] };
  externalAgent?: boolean;
}

export interface SkillDiagnosticRuntime {
  status(): Promise<{ ready: boolean; message: string }>;
  withGuest<T>(action: (cwd: string) => Promise<T>): Promise<T>;
  execute(command: string, cwd: string, timeout: number): Promise<CommandResult>;
  now(): Date;
}

const defaultRuntime: SkillDiagnosticRuntime = {
  status: getSkillVmDiagnosticStatus,
  withGuest: withSkillVmDiagnostics,
  execute: (command, cwd, timeout) => runSkillInVm(command, cwd, timeout),
  now: () => new Date(),
};

function scriptsFor(skill: SkillMeta): string[] {
  return listSkillResources(skill).filter(file => file.startsWith('scripts/') && interpreters[path.extname(file)]);
}

function dependencyChecks(dependencies: Pick<ScriptDependencies, 'python' | 'binaries'>, probe?: SkillProbeResult, prefix = ''): SkillDiagnosticCheck[] {
  return (['python', 'binaries'] as const).flatMap(kind => dependencies[kind].map(entry => {
    const names = entry.split('|');
    const label = `${kind === 'python' ? 'Python package' : 'Executable'}: ${names.join(' or ')}`;
    const known = probe && names.every(name => typeof probe[kind][name] === 'boolean');
    const present = probe && names.some(name => probe[kind][name]);
    return {
      id: `${prefix}${kind}:${entry}`, label,
      status: present ? 'passed' : known ? 'missing' : 'not-checked',
      detail: present ? 'Available in the skill VM.' : known ? 'Missing from the skill VM.' : 'Not verified in the skill VM.',
      ...(!present ? { nextStep: kind === 'python' && probe && !probe.binaries.python3
        ? 'Provide Python 3 in the VM to check Python package metadata.'
        : `Provide ${names.join(' or ')} in the VM image, then run checks again.` } : {}),
    } satisfies SkillDiagnosticCheck;
  }));
}

function checksForScript(file: string, dependencies: ScriptDependencies, probe?: SkillProbeResult): SkillDiagnosticCheck[] {
  const interpreter = interpreters[path.extname(file)];
  const checks = dependencyChecks({ python: [], binaries: [interpreter] }, probe, 'runtime:');
  checks.push(...dependencyChecks(dependencies, probe));
  if (dependencies.anyOf) {
    const choices = dependencies.anyOf.map(group => dependencyChecks(group, probe));
    const passed = choices.some(group => group.every(check => check.status === 'passed'));
    const missing = probe && choices.every(group => group.some(check => check.status === 'missing'));
    const alternatives = dependencies.anyOf.map(group => [
      ...group.python.map(entry => `Python: ${entry.replaceAll('|', ' or ')}`),
      ...group.binaries.map(entry => entry.replaceAll('|', ' or ')),
    ].join(' + ') || 'No additional dependencies').join(' OR ');
    checks.push({
      id: 'alternatives', label: 'One complete alternative',
      status: passed ? 'passed' : missing ? 'missing' : 'not-checked',
      detail: alternatives,
      ...(!passed ? { nextStep: 'Provide every dependency in at least one alternative group inside the VM.' } : {}),
    });
  }
  return checks;
}

function scriptStatus(checks: SkillDiagnosticCheck[]): SkillDiagnosticStatus {
  if (checks.some(check => ['missing', 'error', 'blocked'].includes(check.status))) return 'blocked';
  return checks.every(check => check.status === 'passed') ? 'ready' : 'not-checked';
}

/** Shared application service; IPC receives structured, display-safe metadata rather than source text. */
export class SkillDiagnostics {
  constructor(private readonly runtime: SkillDiagnosticRuntime = defaultRuntime) {}

  catalog(registry: SkillRegistry, context: SkillDiagnosticContext): SkillDiagnosticEntry[] {
    return registry.listAll().map(skill => {
      const access = getSkillAccess(skill, context.role, context.tools);
      let status: SkillDiagnosticStatus = 'not-checked';
      try {
        status = !access.canLoad || context.externalAgent ? 'blocked'
          : !access.canExecute || !scriptsFor(skill).length ? 'instructions-only' : 'not-checked';
      } catch { status = 'blocked'; }
      return { name: skill.name, description: skill.description, source: skill.source, status };
    });
  }

  async inspect(registry: SkillRegistry, name: string, context: SkillDiagnosticContext, runChecks = false): Promise<SkillDiagnosticReport> {
    const skill = registry.find(name);
    if (!skill) throw new Error('Skill is no longer available. Refresh the catalog.');
    const access = getSkillAccess(skill, context.role, context.tools);
    const readable = !!registry.load(skill);
    const rolePermitted = access.canExecute && !context.externalAgent;
    const designated = !skill.agents?.length || skill.agents.includes(context.role);
    const permissionDetail = !access.canLoad ? 'Skill loading is unavailable under this mode or its tool permissions.'
      : !designated ? `Instructions are available; scripts are designated for ${skill.agents!.join(', ')}.`
      : access.canExecute ? `Script execution is permitted for ${context.role}.`
      : `Instructions are available; script execution is not permitted for ${context.role} under the current tool permissions.`;
    const report: SkillDiagnosticReport = {
      name: skill.name, description: skill.description, source: skill.source, role: context.role,
      supportedAgents: [...(skill.agents ?? [])],
      status: 'not-checked', canCheck: false, checkedAt: null, scripts: [],
      checks: [
        { id: 'instructions', label: 'Skill instructions', status: readable ? 'passed' : 'error', detail: readable ? 'Instruction file is readable; its contents remain private.' : 'Instruction file could not be read.', ...(!readable ? { nextStep: 'Repair or reinstall this skill package.' } : {}) },
        { id: 'access', label: 'Agent permissions', status: access.canLoad && !context.externalAgent ? 'passed' : 'blocked', detail: context.externalAgent ? 'External agent CLIs have no private skill-content transport.' : permissionDetail, ...(!rolePermitted ? { nextStep: 'Use a built-in Cowork or Build agent whose tool permissions allow this skill.' } : {}) },
      ],
    };
    const declarations = new Map<string, ScriptDependencies>();
    try {
      const root = skillRootDir(skill);
      for (const file of scriptsFor(skill)) {
        try {
          const dependencies = readScriptDependencies(root!, file);
          declarations.set(file, dependencies);
          report.scripts.push({ path: file, status: 'not-checked', checks: checksForScript(file, dependencies), networkApprovalRequired: !!skill.network });
        } catch {
          report.scripts.push({ path: file, status: 'blocked', checks: [{ id: 'manifest', label: 'Dependency declaration', status: 'error', detail: 'This script has an invalid or unreadable dependency declaration.', nextStep: 'Repair scripts/requirements.json in the installed skill package.' }], networkApprovalRequired: !!skill.network });
        }
      }
    } catch {
      report.checks.push({ id: 'resources', label: 'Bundled scripts', status: 'error', detail: 'The skill resources could not be inspected.', nextStep: 'Repair or reinstall this skill package.' });
    }
    if (!readable || !access.canLoad || context.externalAgent || report.checks.some(check => check.status === 'error')) { report.status = 'blocked'; return report; }
    if (!report.scripts.length || !access.canExecute) { report.status = 'instructions-only'; return report; }
    report.canCheck = declarations.size > 0;

    let vm: { ready: boolean; message: string };
    try { vm = await this.runtime.status(); }
    catch { vm = { ready: false, message: 'The native VM status could not be read.' }; }
    report.checks.push({ id: 'vm', label: 'Native VM', status: vm.ready ? 'passed' : 'blocked', detail: vm.message, ...(!vm.ready ? { nextStep: 'Configure a native VM with guest command transport, verified skill mounts, and network namespace support.' } : {}) });
    if (!vm.ready) { report.status = 'blocked'; return report; }
    if (runChecks && declarations.size) {
      try {
        const command = buildSkillDiagnosticProbe([...declarations.values()], [...declarations.keys()].map(file => interpreters[path.extname(file)]));
        if (command.length > 64 * 1024) throw new Error('Dependency probe exceeds its size limit.');
        const result = await this.runtime.withGuest(cwd => this.runtime.execute(command, cwd, 15));
        if (result.tier !== 'vm' || result.exitCode !== 0) throw new Error('Guest probe failed');
        const probe = parseSkillDiagnosticProbe(result.stdout);
        for (const script of report.scripts) {
          const dependencies = declarations.get(script.path);
          if (!dependencies) continue;
          script.checks = checksForScript(script.path, dependencies, probe);
          script.status = scriptStatus(script.checks);
        }
        report.checkedAt = this.runtime.now().toISOString();
      } catch {
        report.checks.push({ id: 'probe', label: 'Guest dependency check', status: 'error', detail: 'Checks could not complete inside the isolated skill VM. Nothing was installed or executed on the host.', nextStep: 'Verify VM startup, guest command transport, and unshare network isolation, then retry.' });
        report.status = 'blocked'; return report;
      }
    }
    const ready = report.scripts.filter(script => script.status === 'ready').length;
    report.status = ready === report.scripts.length ? 'ready' : ready ? 'partial'
      : report.scripts.some(script => script.status === 'blocked') ? 'blocked' : 'not-checked';
    return report;
  }
}
