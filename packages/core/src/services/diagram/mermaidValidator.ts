import type { DiagramDirection, DiagramType } from '../../types/diagram.js';

export type DiagramIssueSeverity = 'error' | 'warning';

export interface DiagramValidationIssue {
  severity: DiagramIssueSeverity;
  line?: number;
  message: string;
  suggestion?: string;
}

const KNOWN_HEADER_PATTERNS: Array<[RegExp, DiagramType]> = [
  [/^(?:flowchart|graph)\b/i, 'flowchart'],
  [/^sequenceDiagram\b/i, 'sequence'],
  [/^erDiagram\b/i, 'er'],
  [/^architecture(?:-beta)?\b/i, 'architecture'],
  [/^C4(?:Context|Container|Component|Dynamic|Deployment)\b/i, 'c4'],
  [/^classDiagram(?:-v2)?\b/i, 'class'],
  [/^stateDiagram(?:-v2)?\b/i, 'state'],
  [/^mindmap\b/i, 'mindmap'],
  [/^timeline\b/i, 'timeline'],
  [/^gantt\b/i, 'gantt'],
  [/^gitGraph\b/i, 'gitGraph'],
  [/^pie\b/i, 'pie'],
  [/^quadrantChart\b/i, 'quadrant'],
  [/^xychart(?:-beta)?\b/i, 'xychart'],
];

const EXTRA_VALID_HEADERS = /^(?:journey|requirementDiagram|block-beta|sankey-beta|packet-beta|kanban|zenuml)\b/i;

function firstDeclarationLine(source: string): { text: string; line: number } | null {
  const lines = source.split(/\r?\n/);
  let inDirective = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (inDirective) {
      if (trimmed.includes('}%%')) inDirective = false;
      continue;
    }
    if (trimmed.startsWith('%%{')) {
      if (!trimmed.includes('}%%')) inDirective = true;
      continue;
    }
    if (trimmed.startsWith('%%')) continue;
    if (/^```/.test(trimmed)) continue;
    return { text: trimmed, line: i + 1 };
  }
  return null;
}

/** Detect the Mermaid diagram type from the declaration header. */
export function detectDiagramType(source: string): DiagramType {
  const first = firstDeclarationLine(source);
  if (!first) return 'other';
  for (const [pattern, type] of KNOWN_HEADER_PATTERNS) {
    if (pattern.test(first.text)) return type;
  }
  return 'other';
}

/** Extract flowchart/graph layout direction if declared in the header. */
export function detectDiagramDirection(source: string): DiagramDirection | undefined {
  const first = firstDeclarationLine(source);
  if (!first) return undefined;
  const match = /^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/i.exec(first.text);
  if (!match) return undefined;
  return match[1].toUpperCase() as DiagramDirection;
}

function stripQuotedSegments(line: string): string {
  return line.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)*'/g, "''");
}

function checkFlowchartLine(line: string, lineNo: number, issues: DiagramValidationIssue[]): void {
  const trimmed = line.trim();
  if (/^(?:style|classDef|linkStyle|class|click|direction|subgraph|end)\b/i.test(trimmed)) return;

  // Catch dangling edge operators with no target node.
  if (/(?:-->|---|-\.-|-\.->|==>|<-->|o--o|x--x)(?:\|[^|]*\|)?\s*$/.test(trimmed)) {
    issues.push({
      severity: 'error',
      line: lineNo,
      message: 'Edge arrow is missing a target node at end of line.',
      suggestion: 'Complete the connection with a target node (e.g. A --> B).',
    });
  }

  // Catch unquoted parentheses/braces inside standard square-bracket node labels like id[Label (info)].
  // Exclude valid shape delimiters: [("...")], [[...]], [/.../], [\...\], ["..."].
  const bracketRegex = /([a-zA-Z0-9_.-]+)\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = bracketRegex.exec(trimmed)) !== null) {
    const inner = match[2];
    const isQuoted = inner.startsWith('"') && inner.endsWith('"');
    const isSpecialShape =
      (inner.startsWith('(') && inner.endsWith(')')) ||
      (inner.startsWith('[') && inner.endsWith(']')) ||
      (inner.startsWith('/') && (inner.endsWith('/') || inner.endsWith('\\'))) ||
      (inner.startsWith('\\') && (inner.endsWith('/') || inner.endsWith('\\')));
    if (isQuoted || isSpecialShape) continue;

    if (/[(){}]/.test(inner)) {
      issues.push({
        severity: 'error',
        line: lineNo,
        message: `Unquoted special character in node "${match[1]}" label: [${inner}].`,
        suggestion: `Wrap the label in double quotes: ${match[1]}["${inner.replace(/"/g, "'")}"]`,
      });
    }
  }
}

function checkSequenceLine(line: string, lineNo: number, issues: DiagramValidationIssue[]): void {
  const trimmed = line.trim();
  if (/^(?:participant|actor|create|destroy|note|loop|alt|else|opt|par|and|critical|option|break|rect|box|end|autonumber|activate|deactivate|title|link|links|properties)\b/i.test(trimmed)) {
    return;
  }
  const hasArrow = /(?:-->>|->>|-->|->|--x|-x|--\)|-\))/.test(trimmed);
  if (hasArrow && !trimmed.includes(':')) {
    issues.push({
      severity: 'error',
      line: lineNo,
      message: 'Sequence diagram message is missing ": message text".',
      suggestion: 'Format sequence messages as: ActorA->>ActorB: Action description',
    });
  }
}

/** Validate Mermaid syntax and structure with line-numbered diagnostics. */
export function validateMermaidSource(source: string): DiagramValidationIssue[] {
  const issues: DiagramValidationIssue[] = [];
  if (!source || !source.trim()) {
    issues.push({
      severity: 'error',
      line: 1,
      message: 'Mermaid source is empty.',
      suggestion: 'Provide a Mermaid diagram header (e.g. flowchart TB, sequenceDiagram, erDiagram, architecture-beta) and body.',
    });
    return issues;
  }

  const lines = source.split(/\r?\n/);

  // Reject accidental markdown code fences.
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) {
      issues.push({
        severity: 'error',
        line: i + 1,
        message: 'Unexpected Markdown code fence (```) inside Mermaid source.',
        suggestion: 'Remove ```mermaid and closing ``` fences — store raw Mermaid syntax only.',
      });
    }
  }

  const first = firstDeclarationLine(source);
  if (!first) {
    issues.push({
      severity: 'error',
      line: 1,
      message: 'No Mermaid diagram declaration found.',
      suggestion: 'Start with flowchart TB, sequenceDiagram, erDiagram, architecture-beta, classDiagram, or stateDiagram-v2.',
    });
    return issues;
  }

  const diagramType = detectDiagramType(source);
  if (diagramType === 'other' && !EXTRA_VALID_HEADERS.test(first.text)) {
    issues.push({
      severity: 'error',
      line: first.line,
      message: `Unrecognized Mermaid diagram header "${first.text}".`,
      suggestion: 'Start with a supported header: flowchart TB, sequenceDiagram, erDiagram, architecture-beta, C4Context, classDiagram, stateDiagram-v2, mindmap, timeline, gantt, gitGraph, pie, quadrantChart, or xychart-beta.',
    });
  }

  const endBlockStack: Array<{ keyword: string; line: number }> = [];
  const braceStack: Array<{ line: number }> = [];
  let inDirective = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || /^```/.test(trimmed)) continue;
    if (inDirective) {
      if (trimmed.includes('}%%')) inDirective = false;
      continue;
    }
    if (trimmed.startsWith('%%{')) {
      if (!trimmed.includes('}%%')) inDirective = true;
      continue;
    }
    if (trimmed.startsWith('%%')) continue;

    // Skip the declaration header line for line-level body checks.
    if (lineNo === first.line) continue;

    // Track `subgraph`/`loop`/`alt`... `end` blocks in diagram types that use `end`.
    if (diagramType === 'flowchart') {
      if (/^subgraph\b/i.test(trimmed)) {
        endBlockStack.push({ keyword: 'subgraph', line: lineNo });
      } else if (/^end\s*$/i.test(trimmed)) {
        if (endBlockStack.length === 0) {
          issues.push({
            severity: 'error',
            line: lineNo,
            message: 'Unexpected "end" without a matching "subgraph".',
            suggestion: 'Remove the stray "end" or add the missing "subgraph" opener.',
          });
        } else {
          endBlockStack.pop();
        }
      }
      checkFlowchartLine(raw, lineNo, issues);
    } else if (diagramType === 'sequence') {
      const opener = /^(loop|alt|opt|par|critical|break|rect|box)\b/i.exec(trimmed);
      if (opener) {
        endBlockStack.push({ keyword: opener[1].toLowerCase(), line: lineNo });
      } else if (/^end\s*$/i.test(trimmed)) {
        if (endBlockStack.length === 0) {
          issues.push({
            severity: 'error',
            line: lineNo,
            message: 'Unexpected "end" without a matching sequence block (loop/alt/opt/par/rect/box).',
          });
        } else {
          endBlockStack.pop();
        }
      }
      checkSequenceLine(raw, lineNo, issues);
    }

    // Track curly braces in block-based diagrams (er, class, state, c4).
    if (diagramType === 'er' || diagramType === 'class' || diagramType === 'state' || diagramType === 'c4') {
      const stripped = stripQuotedSegments(trimmed);
      for (const ch of stripped) {
        if (ch === '{') {
          braceStack.push({ line: lineNo });
        } else if (ch === '}') {
          if (braceStack.length === 0) {
            issues.push({
              severity: 'error',
              line: lineNo,
              message: 'Unexpected closing "}" without a matching "{".',
            });
          } else {
            braceStack.pop();
          }
        }
      }
    }
  }

  for (const open of endBlockStack) {
    issues.push({
      severity: 'error',
      line: open.line,
      message: `Unclosed "${open.keyword}" block opened at line ${open.line}.`,
      suggestion: `Add a matching "end" statement to close "${open.keyword}".`,
    });
  }

  for (const open of braceStack) {
    issues.push({
      severity: 'error',
      line: open.line,
      message: `Unclosed "{" block opened at line ${open.line}.`,
      suggestion: 'Add a matching "}" closing brace.',
    });
  }

  return issues;
}

/** Format validation issues into clear feedback for users and the Diagram agent. */
export function formatDiagramIssues(issues: DiagramValidationIssue[]): string {
  if (issues.length === 0) {
    return '[OK] Mermaid syntax is valid. No structural or syntax issues detected.';
  }
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const lines: string[] = [`Found ${errors.length} error(s) and ${warnings.length} warning(s):`];
  for (const issue of issues) {
    const loc = issue.line ? `line ${issue.line}` : 'diagram';
    const tag = issue.severity === 'error' ? 'ERROR' : 'warn ';
    lines.push(`${tag} [${loc}] ${issue.message}`);
    if (issue.suggestion) {
      lines.push(`      Suggestion: ${issue.suggestion}`);
    }
  }
  if (errors.length > 0) {
    lines.push('\nFix all ERRORs with update_diagram, then validate again before finishing.');
  }
  return lines.join('\n');
}
