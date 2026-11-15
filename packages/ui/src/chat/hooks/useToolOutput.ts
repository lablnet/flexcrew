import { useEffect, useState } from 'react';
import { isToolOutputError } from '../lib/toolOutput.js';

/** Own output classification and expansion behavior outside the presentational component. */
export function useToolOutput(content: string, pending?: boolean) {
  const isError = isToolOutputError(content);
  const hasContent = content.trim().length > 0;
  const [userToggled, setUserToggled] = useState(false);
  const [expanded, setExpanded] = useState(isError);
  useEffect(() => { if (!userToggled && isError) setExpanded(true); }, [isError, userToggled]);
  return {
    isError, hasContent, isSuccess: !pending && hasContent && !isError, expanded,
    lines: content ? content.split(/\r?\n/).length : 0,
    markdown: /```/.test(content),
    toggle: () => { setUserToggled(true); setExpanded(previous => !previous); },
  };
}
