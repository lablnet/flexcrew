import { useEffect, useState } from 'react';

/** Own output classification and expansion behavior outside the presentational component. */
export function useToolOutput(content: string, pending?: boolean) {
  const isError = /^\[ERROR\]/i.test(content) || /Exit:\s*[1-9]/i.test(content) ||
    /\[FAIL\]|command not found|No such file or directory|\[DENIED BY USER\]/i.test(content);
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
