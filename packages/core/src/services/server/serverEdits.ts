/**
 * Find-and-replace edits applied to the real text of a file on a server. The agent only ever saw
 * the file with secrets masked, so edits are matched against the real text here: a value shown to it
 * as `[hidden]` is never part of what it sends back, and stays as it is in the file.
 */
import { ServerInputError } from './serverInput.js';

export interface ServerEdit {
  find: string;
  replace: string;
}

/** Applies the edits in order; each `find` must appear exactly once in the text as it is at that point. */
export function applyServerEdits(text: string, edits: readonly ServerEdit[]): string {
  if (edits.length === 0) throw new ServerInputError('Give at least one edit.');
  let result = text;
  edits.forEach((edit, index) => {
    const which = edits.length > 1 ? `Edit ${index + 1}: ` : '';
    if (!edit.find) throw new ServerInputError(`${which}find is empty.`);
    const first = result.indexOf(edit.find);
    if (first < 0) {
      const masked = /\[hidden\]|\[private key hidden\]/.test(edit.find);
      throw new ServerInputError(`${which}the text to find is not in the file.${masked
        ? ' It contains a [hidden] value, which is not the real text. Choose a find that does not include the hidden part.'
        : ' Read the file again and copy the text exactly, including spaces.'}`);
    }
    if (/\[hidden\]|\[private key hidden\]/.test(edit.replace)) {
      throw new ServerInputError(`${which}the replacement contains a [hidden] value, which would replace the real one with that word. Leave the hidden part out of the edit.`);
    }
    if (result.indexOf(edit.find, first + 1) >= 0) throw new ServerInputError(`${which}the text to find appears more than once. Include more of the surrounding lines.`);
    result = result.slice(0, first) + edit.replace + result.slice(first + edit.find.length);
  });
  return result;
}
