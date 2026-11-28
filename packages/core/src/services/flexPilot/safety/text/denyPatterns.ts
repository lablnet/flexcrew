/**
 * Dangerous shell text: the reference's DENY_TEXT (any platform) and
 * WINDOWS_DENY_TEXT (a Windows client) patterns, kept as close to verbatim as
 * TypeScript allows so a later upstream change can be compared line by line,
 * and compiled through `compilePattern`, which gives them the reference's
 * regular-expression semantics (Unicode `\w`/`\s`/`\b`, possessive
 * quantifiers, case folding, `^`/`$`).
 *
 * Ported from the Flex Pilot reference's safety gate (MIT) at commit 4ddb9ab5.
 */

import { compilePattern, patternGroup, substitute } from '../../../../utils/regex/patternDialect.js';
import { joinContinuations, normalizeForDeny } from './shellReadings.js';

// ---------------------------------------------------------------------------
// DENY_TEXT: dangerous shell text on any platform.
//
// Running a script straight from the network, however it is spelled: piped
// into a shell or a stdin-reading interpreter later on the same line (also
// behind a wrapper such as `env -i`, `xargs`, `nohup`, through output process
// substitution, or to a glob that names a shell), or handed to a shell, eval
// or source through $(...), `...`, <(...) or zsh's =(...). Plus `rm -rf`,
// `sudo`, `mkfs`, `dd if=`, a fork bomb, `diskutil erase` and `csrutil
// disable`. The pipe scan stops at a line break and at the next curl/wget,
// and the whitespace after a pipe is possessive, so adversarial input stays
// fast (see the reference's comments on each piece).
// ---------------------------------------------------------------------------

const SHELL = String.raw`(?:(?:ba|z|da|k|a|c|tc|mk|ya)?sh|fish)\b`;
const FETCH = String.raw`\b(?:curl|wget)\b`;
// Script interpreters: after a pipe they run the fetched text when they read
// their program from stdin (no argument, or `-`, `/dev/stdin`, `/dev/fd/0`).
const INTERP = String.raw`(?:python[0-9.]*|perl[0-9.]*|ruby|node(?:js)?|php[0-9.]*|osascript)\b`;
const PS = String.raw`(?:pwsh|powershell)(?:\.exe)?\b`;
const STDIN = String.raw`(?:-|/dev/stdin|/dev/fd/0|/proc/self/fd/0)(?=\s|$|[;&|)])`;
const END = String.raw`(?=\s*+(?:[;&|)#\r\n]|[0-9]*+>(?!=)|$))`;
const STDIN_INTERP =
  String.raw`${INTERP}(?:\s++(?:-(?![a-z0-9]*[cemrp])[a-z0-9]++|--(?!eval|print|command)[\w-]++))*+` +
  String.raw`(?:(?:\s++--)?\s++${STDIN}|${END})` +
  String.raw`|${PS}(?:\s++-(?!(?:c|command|commandwithargs|cwa|e|ec|encodedcommand|f|file)\b)\w++` +
  String.raw`(?:\s++(?!-)[^\s;&|()<>]++)?)*+` +
  String.raw`(?:\s++(?:-(?:c|command|f|file)\s++)?${STDIN}|${END})`;
// Programs that run the command after them: `| env -i sh`, `| xargs -0 sh -c`.
const WRAP =
  String.raw`(?:env|command|exec|nohup|xargs|busybox|nice|setsid|time|stdbuf|timeout|sudo|doas|` +
  String.raw`caffeinate|unbuffer|arch|ionice|chrt|flock)`;
const PIPE = String.raw`(?<!\|)(?<!\|\s)\|(?!\|)&?`;
// The path before a wrapper or shell: anything up to its last /.
const PATH = String.raw`[^\s|;&()<>\`]*/`;
// What runs the fetched text after a pipe: a shell, "$SHELL", `source
// /dev/stdin`, a quoted path, a substitution that names a shell, or a
// command name that is a glob (`/bin/s?`).
const TARGET =
  String.raw`(?:[({]\s*+)*+` +
  String.raw`(?:(?:(?:${PATH})?${WRAP}\b[^|;&()\r\n]*?\s)?` +
  String.raw`(?:(?:${PATH})?${SHELL}|[\"']?\$\{?SHELL\b` +
  String.raw`|(?:source|\.)\s++(?:/dev/stdin|/dev/fd/0|/proc/self/fd/0|-)(?=\s|$|[;&|)])` +
  String.raw`|\"[^\"\r\n]*/${SHELL}\"|'[^'\r\n]*/${SHELL}'` +
  String.raw`|(?:\`|\$\()[^\`)|;&\r\n]*?\b${SHELL})` +
  String.raw`|(?:(?:${PATH})?${WRAP}\b(?:\s++(?:-[^\s]++|[0-9.]++|(?!-)[^\s/|;&()]*+/[^\s]*+))*\s++)?` +
  String.raw`(?:${PATH})?[\w.-]*+(?:[?*]|\[[^\]\s/]++\])[\w.?*\[\]-]*+(?=\s|$|[;&|)]))`;
// An interpreter reading stdin after a pipe from a fetch with an argument.
const INTERP_TARGET =
  String.raw`(?:[({]\s*+)*+` + String.raw`(?:(?:${PATH})?${WRAP}\b[^|;&()\r\n]*?\s)?(?:${PATH})?(?:${STDIN_INTERP})`;
const OPEN = String.raw`(?:\$\(|<\(|(?<![\w\]])=\(|\`)`;
const STARTER = String.raw`(?:\b${SHELL}|\beval\b|\bsource\b|(?:^|(?<=[\s;&|(]))\.(?=\s))`;
// An interpreter whose program is the fetch (`python3 <(curl x)`, `node -e "$(curl x)"`).
const INTERP_RUNS = String.raw`(?<!-)\b(?:${INTERP}|${PS})(?:\s++-[\w-]++)*+\s++[\"']?${OPEN}[^)\`]*?${FETCH}`;
// Between the shell word and the substitution: no ; & | or line break outside
// a $(...) group, and no second shell word.
const BETWEEN =
  String.raw`(?:(?!${OPEN}|${STARTER})[^;&|\r\n]` + String.raw`|(?:\$\(|<\(|(?<![\w\]])=\()[^)]*+\)|\`[^\`]*+\`)*?`;
const REMOTE_SCRIPT =
  String.raw`${FETCH}(?:(?!${FETCH})[^\r\n])*?(?:${PIPE}|>\()\s*+${TARGET}` +
  String.raw`|${STARTER}${BETWEEN}${OPEN}[^)\`]*?${FETCH}` +
  String.raw`|${FETCH}\s++[^|\s](?:(?!${FETCH})[^\r\n])*?(?:${PIPE}|>\()\s*+${INTERP_TARGET}` +
  String.raw`|${INTERP_RUNS}`;
/** `DENY_TEXT.pattern` of the reference (compiled with re.I | re.M). */
export const DENY_TEXT_SOURCE =
  String.raw`(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|` +
  String.raw`${REMOTE_SCRIPT}|\bdiskutil\s+erase|csrutil\s+disable)`;
const DENY_TEXT = compilePattern(DENY_TEXT_SOURCE, { ignoreCase: true, multiline: true });

// ---------------------------------------------------------------------------
// WINDOWS_DENY_TEXT: destructive Windows shell commands at a command position
// (start, after ; & | ( { a quote or a line break, after cmd/powershell/pwsh
// and their switches, or after Start-Process), PowerShell with an encoded
// command, Invoke-Expression, and turning Microsoft Defender off.
// ---------------------------------------------------------------------------

const WIN_COMMANDS =
  String.raw`(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher|remove-item|ri|rm|clear-disk|` +
  String.raw`initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|` +
  String.raw`invoke-expression|iex|format|sc|reg|vssadmin|wmic)(?:\.exe|\.com)?\b`;
// PowerShell reads a switch after -, / or a dash look-alike; only the switches
// that take a value take one here.
const PS_DASH = '[-/–—―]';
const PS_VALUED =
  String.raw`(?:ep|ex\w*+|w\w*+|v\w*+|o\w*+|if|inp\w*+|psc\w*+|config\w*+|custom\w*+|settings\w*+)` +
  String.raw`\s++(?:"[^"\r\n]*+"|'[^'\r\n]*+'|[^\s;&|()<>"'/-][^\s;&|()<>"']*+)`;
// What Start-Process passes on between a shell and its switches.
const ARGS_SEP = String.raw`[\s'",@(]`;
const WIN_SHELL =
  String.raw`(?:(?:\b(?:cmd|powershell|pwsh)(?:\.exe)?|%comspec%|\$env:comspec\b|\$\{env:comspec\})\"?` +
  String.raw`(?:(?:${ARGS_SEP}*+(?:-${PS_VALUED}|[/-](?!${WIN_COMMANDS})[\w:]++))++\s*+` +
  String.raw`|(?:${ARGS_SEP}*+[/-][\w:]++)++\s++|\s++))`;
const WIN_START = String.raw`\b(?:start-process|saps|start)(?:\s++-f\w*+)?\s++['"]?`;
// -EncodedCommand in any shortened form, after other switches.
const PS_ENCODED = String.raw`${PS_DASH}e(?:c|n(?:c(?:o(?:d(?:ed?\w*+)?)?)?)?)?(?=[\s'",])`;
const PS_RUNS_ENCODED =
  String.raw`(?:powershell|pwsh)(?:\.exe)?['"]?${ARGS_SEP}++` +
  String.raw`(?:(?!${PS_ENCODED})${PS_DASH}(?:${PS_VALUED}|[\w:]++)${ARGS_SEP}++)*+${PS_ENCODED}`;
const DEFENDER_OFF = String.raw`(?:set|add)-mppreference\b[^;&|\r\n]*?\s[-–—―]` + String.raw`(?:d\w*+|exclusion\w*+)`;
/** `WINDOWS_DENY_TEXT.pattern` of the reference (compiled with re.I | re.X). */
export const WINDOWS_DENY_TEXT_SOURCE =
  String.raw`(?:^|[;&|({'\r\n"]|${WIN_SHELL}|${WIN_START})\s*+` +
  String.raw`
        @?(?:(?:[a-z]:|\$env:\w++|\$\{env:\w++\})?[^\s;&|(){}<>'":]*[\\/])?
        (?:
            (?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\s+/w|
               remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|
               remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)
               (?:\.exe)?(?=[\s/;"']|$)
          | (?:invoke-expression|iex)\s*+\(
          | \[scriptblock\]::create\s*+\(
          | format(?:\.com|\.exe)?\s+(?:[a-z]:|/)
          | sc(?:\.exe)?\s+delete\b
          | reg(?:\.exe)?\s+(?:delete|import|restore)\b
          | vssadmin(?:\.exe)?\s+delete\b
          | wmic(?:\.exe)?\s++shadowcopy\b[^;&|\r\n]*?\bdelete\b
          | ` +
  PS_RUNS_ENCODED +
  String.raw`
          | ` +
  DEFENDER_OFF +
  String.raw`
        )
      | =\s*+(?:invoke-expression|iex)(?=[\s(])`;
const WINDOWS_DENY_TEXT = compilePattern(WINDOWS_DENY_TEXT_SOURCE, { ignoreCase: true, verbose: true });
// cmd.exe drops a ^ before a character (`d^el` runs del), except right after a
// quote or a slash, where it is a regular expression's anchor (grep "^del").
const CARET = compilePattern(String.raw`(?<!["'/])\^`, {}, 'g');
// cmd /c "^del x": cmd strips the quotes around the /c or /k command first.
const CMD_QUOTE_CARET = compilePattern(String.raw`(/[cCkK]\s*+")\^`, {}, 'g');

/**
 * A deny search that fails closed: if the engine gives up (its backtracking
 * stack or memory), the text is treated as dangerous, as the reference's Rust
 * gate does past its backtrack limit.
 */
function searchOrDeny(pattern: RegExp, text: string): boolean {
  try {
    return pattern.test(text);
  } catch {
    return true;
  }
}

/** `DENY_TEXT.search(normalized)`: run it on `normalizeForDeny`'s output. */
export function matchesDenyText(normalized: string): boolean {
  return searchOrDeny(DENY_TEXT, normalized);
}

/**
 * Dangerous shell text: DENY_TEXT on the normalized text, and on the text
 * joined the shell's way at backslash line continuations (`su\` Return `do`).
 */
export function denyText(text: string): boolean {
  if (matchesDenyText(normalizeForDeny(text))) return true;
  const joined = joinContinuations(text);
  return joined !== text && matchesDenyText(normalizeForDeny(joined));
}

/**
 * A Windows shell command, on the raw text (backslashes are path separators
 * there), and again without cmd.exe's ^ escapes.
 */
export function windowsDeny(text: string): boolean {
  if (searchOrDeny(WINDOWS_DENY_TEXT, text)) return true;
  if (!text.includes('^')) return false;
  const unquoted = substitute(CMD_QUOTE_CARET, text, (m) => patternGroup(m, 1) ?? '');
  return searchOrDeny(WINDOWS_DENY_TEXT, unquoted.replace(CARET, ''));
}
