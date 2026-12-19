export function normalizeToolName(name: unknown): string {
  if (typeof name === 'string' && name.trim()) return name;
  if (name && typeof name === 'object' && 'name' in name) {
    const nested = (name as { name?: unknown }).name;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return 'tool';
}

export function normalizeToolInput(input: unknown): Record<string, unknown> {
  let value = input;

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const obj = value as Record<string, unknown>;
  if (obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)) {
    return obj.args as Record<string, unknown>;
  }

  return obj;
}

export function toolInputLabel(input: unknown): string {
  const args = normalizeToolInput(input);
  const candidates = [
    'path', 'command', 'task_id', 'script', 'url', 'symbol', 'old_name',
    'module', 'ref', 'query', 'instruction', 'file_path', 'pattern', 'message', 'title',
    'page_name', 'document_name', 'page_id', 'format', 'label',
  ];
  const port = args.port;
  if (typeof port === 'number') return `port ${port}`;
  for (const key of candidates) {
    const val = args[key];
    if (typeof val === 'string' && val.trim()) return val;
  }
  return '';
}

export function normalizeToolResult(output: unknown): string {
  if (output == null) return '';

  if (typeof output === 'string') return output;

  // Multimodal tool results may arrive as bare content blocks. Keep image bytes out of logs.
  if (Array.isArray(output)) return normalizeToolResult({ content: output });

  if (typeof output === 'object') {
    const obj = output as Record<string, unknown>;

    if (typeof obj.content === 'string') return obj.content;

    if (Array.isArray(obj.content)) {
      return obj.content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as { text?: string }).text === 'string') {
            return (part as { text: string }).text;
          }
          return '';
        })
        .join('');
    }

    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.output === 'string') return obj.output;

    try {
      return JSON.stringify(output);
    } catch {
      return '[unserializable tool result]';
    }
  }

  return String(output);
}

export function isEditToolName(name: string): boolean {
  return (
    name === 'write_file'
    || name === 'edit_file'
    || name === 'apply_proposed_edit'
    || name === 'undo_shell_edit'
    || name === 'apply_search_replace'
    || name === 'propose_edit'
  );
}

export function isFileChangeResult(content: string): boolean {
  if (!content || content === '[object Object]') return false;
  if (/```diff/.test(content)) return true;
  if (/\[OK\] (?:Edited|Wrote|Applied proposal|Undid shell edits) /.test(content)) return true;
  if (/^@@ -\d+/m.test(content)) return true;
  if (/^--- a\//m.test(content) && /^\+{3} b\//m.test(content)) return true;
  return false;
}

export function shouldShowFileDiff(toolName: string, content: string): boolean {
  if (!content || content === '[object Object]') return false;
  if (content.startsWith('[ERROR]') || content.startsWith('[DENIED BY USER]') || content.startsWith('[OK] No changes')) return false;
  if (isEditToolName(toolName)) return true;
  return isFileChangeResult(content);
}

export function toolActionLabel(name: string): string {
  if (name === 'read_file') return 'Read';
  if (name === 'write_file') return 'Write';
  if (name === 'edit_file' || name === 'apply_search_replace') return 'Edit';
  if (name === 'run_command' || name === 'execute_command' || name === 'run_shell') return 'Run';
  if (name === 'web_search') return 'Search';
  if (name === 'list_files') return 'List files';
  if (name === 'start_background_task') return 'Start background task';
  if (name === 'stop_background_task') return 'Stop background task';
  if (name === 'wake_me_later') return 'Set a wake-up';
  if (name === 'save_memory') return 'Save to memory';
  if (name === 'pull_request_feedback') return 'Read pull request feedback';
  if (name === 'read_memory') return 'Read memory';
  if (name === 'delete_memory') return 'Delete from memory';
  if (name === 'watch_background_task') return 'Watch background task';
  if (name === 'get_background_task_output') return 'Get task output';
  if (name === 'list_background_tasks') return 'List background tasks';
  if (name === 'wait_for_port') return 'Wait for port';
  if (name === 'list_project_scripts') return 'List scripts';
  if (name === 'run_project_script') return 'Run script';
  if (name === 'run_tests') return 'Run tests';
  if (name === 'typecheck') return 'Typecheck';
  if (name === 'lint') return 'Lint';
  if (name === 'dependency_audit') return 'Dependency audit';
  if (name === 'git_stash') return 'Git stash';
  if (name === 'git_stash_pop') return 'Git stash pop';
  if (name === 'git_show') return 'Git show';
  if (name === 'git_blame') return 'Git blame';
  if (name === 'http_request') return 'HTTP request';
  if (name === 'read_env_example') return 'Read env example';
  if (name === 'find_references') return 'Find references';
  if (name === 'rename_symbol') return 'Rename symbol';
  if (name === 'import_graph') return 'Import graph';
  if (name === 'parse_diagnostics') return 'Parse diagnostics';
  if (name === 'open_url') return 'Open URL';
  if (name === 'copy_to_clipboard') return 'Copy to clipboard';
  if (name === 'desktop_notify') return 'Notify';
  if (name === 'desktop_observe') return 'Observe desktop';
  if (name === 'desktop_accessibility') return 'Inspect UI tree';
  if (name === 'desktop_act') return 'Control desktop';
  if (name === 'app_control') return 'Test app';
  if (name === 'web_browser') return 'Browse in background';
  if (name === 'start_session') return 'Start nested chat';
  if (name === 'compare_to_design') return 'Compare to design';
  if (name === 'read_terminal') return 'Read terminal';
  if (name === 'present_plan') return 'Present plan';
  if (name === 'report_findings') return 'Report findings';
  if (name === 'list_mcp_servers') return 'List MCP servers';
  if (name === 'ask_multiple_choice') return 'Questions for you';
  if (name === 'read_diagram') return 'Read diagram';
  if (name === 'update_diagram') return 'Update diagram';
  if (name === 'validate_mermaid') return 'Validate Mermaid';
  if (name === 'export_diagram') return 'Export diagram';
  const cleaned = name.replace(/_/g, ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function toolActivityLabel(toolName: string, input: unknown): string {
  const normName = normalizeToolName(toolName);
  if (normName === 'use_skill' || normName === 'read_skill_resource') {
    const name = normalizeToolInput(input).name;
    return typeof name === 'string' && /^[\w:-]+$/.test(name) ? `Reading ${name} skill` : 'Reading skill';
  }
  const target = toolInputLabel(input);
  const action = toolActionLabel(normName);
  if (!target) return action;
  const basename = target.split('/').pop() || target;
  return `${action} · ${basename.slice(0, 40)}`;
}

export function shouldShowToolOutput(toolName: string, content: string): boolean {
  if (!content || content === '[object Object]') return false;
  return !shouldShowFileDiff(toolName, content);
}
