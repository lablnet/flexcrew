import { useEffect, useMemo, useState, type KeyboardEvent, type RefObject } from 'react';
import type { SkillInfo } from '../../../shared/types.js';

interface SkillMentionMenuOptions {
  text: string;
  setText(value: string): void;
  skills: SkillInfo[];
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  baseKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void;
}

/** Own skill-mention filtering and keyboard selection independently of composer layout. */
export function useSkillMentionMenu({
  text,
  setText,
  skills,
  textareaRef,
  baseKeyDown,
}: SkillMentionMenuOptions) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // Extract mention match ending at cursor position or end of text
  const mentionInfo = useMemo(() => {
    const el = textareaRef.current;
    const cursorPos = el?.selectionStart ?? text.length;
    const textBeforeCursor = text.slice(0, cursorPos);
    // Match @query preceded by start of string or whitespace
    const match = textBeforeCursor.match(/(?:^|\s)@([a-zA-Z0-9_:.-]*)$/);
    if (!match) return null;
    const query = match[1] ?? '';
    // Calculate index where '@' begins
    const atIndex = match.index! + (match[0].startsWith(' ') || match[0].startsWith('\n') ? 1 : 0);
    return {
      query,
      atIndex,
      cursorPos,
    };
  }, [text, textareaRef]);

  const showSkillMenu = !dismissed && mentionInfo !== null;
  const skillQuery = mentionInfo?.query ?? '';

  // Reset dismissed state when query changes
  useEffect(() => {
    setDismissed(false);
  }, [skillQuery]);

  const filteredSkills = useMemo(() => {
    if (!showSkillMenu) return [];
    const q = skillQuery.toLowerCase().trim();
    if (!q) return skills;
    return skills
      .filter((s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
      .sort((a, b) => {
        const aName = a.name.toLowerCase();
        const bName = b.name.toLowerCase();
        const aStarts = aName.startsWith(q) ? 1 : 0;
        const bStarts = bName.startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        const aNameInc = aName.includes(q) ? 1 : 0;
        const bNameInc = bName.includes(q) ? 1 : 0;
        if (aNameInc !== bNameInc) return bNameInc - aNameInc;
        return aName.localeCompare(bName);
      });
  }, [skills, showSkillMenu, skillQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [skillQuery]);

  const applySkill = (skill: SkillInfo) => {
    if (!mentionInfo) return;
    const { atIndex, cursorPos } = mentionInfo;
    const before = text.slice(0, atIndex);
    const after = text.slice(cursorPos);
    const replacement = `@${skill.name} `;
    const nextText = `${before}${replacement}${after}`;
    setText(nextText);
    setSelectedIndex(0);
    setDismissed(true);

    // Set cursor position after inserted skill
    setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const newPos = atIndex + replacement.length;
        el.setSelectionRange(newPos, newPos);
      }
    }, 0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (showSkillMenu && e.key === 'Escape') {
      e.preventDefault();
      setDismissed(true);
      return;
    }
    if (showSkillMenu && filteredSkills.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredSkills.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredSkills.length) % filteredSkills.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const skill = filteredSkills[selectedIndex] ?? filteredSkills[0];
        if (skill) applySkill(skill);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissed(true);
        return;
      }
    }
    baseKeyDown(e);
  };

  return {
    showSkillMenu,
    skillQuery,
    filteredSkills,
    selectedIndex,
    setSelectedIndex,
    applySkill,
    onKeyDown,
  };
}

