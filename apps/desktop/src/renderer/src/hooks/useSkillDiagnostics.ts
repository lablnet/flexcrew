import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SkillDiagnosticCatalog, SkillDiagnosticReport } from '@flexcrew/core/types/skillDiagnostics.js';

/** Own catalog I/O, selection, report snapshots and stale-request suppression outside the view. */
export function useSkillDiagnostics(onCheckingChange?: (checking: boolean) => void) {
  const [catalog, setCatalog] = useState<SkillDiagnosticCatalog | null>(null);
  const [reports, setReports] = useState<Record<string, SkillDiagnosticReport>>({});
  const [selectedName, setSelectedName] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [checkingName, setCheckingName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const checking = useRef(false);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true); setError(''); setCatalog(null); setReports({}); setDetailLoading(false);
    try {
      const next = await window.agentApi.skillDiagnosticCatalog();
      if (generation.current !== request) return;
      setCatalog(next); setReports({});
      setSelectedName(previous => next.skills.some(skill => skill.name === previous) ? previous : next.skills[0]?.name ?? '');
    } catch (failure) {
      if (generation.current === request) setError(failure instanceof Error ? failure.message : 'Could not load skills.');
    } finally { if (generation.current === request) setLoading(false); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    let stateKey: string | undefined;
    const unsubscribe = window.agentApi.onState(state => {
      const nextKey = JSON.stringify([state.projectRoot, state.role, state.model]);
      if (stateKey !== nextKey) void refresh();
      stateKey = nextKey;
    });
    const unsubscribeSettings = window.agentApi.onSettingsChanged(() => void refresh());
    return () => { mounted.current = false; generation.current++; unsubscribe(); unsubscribeSettings(); };
  }, [refresh]);

  useEffect(() => {
    if (!catalog || !selectedName || reports[selectedName]) { setDetailLoading(false); return; }
    let cancelled = false;
    const request = generation.current;
    setDetailLoading(true); setError('');
    void window.agentApi.inspectSkill(selectedName).then(result => {
      if (cancelled || generation.current !== request) return;
      if (result.scope !== catalog.scope) { void refresh(); return; }
      setReports(previous => ({ ...previous, [selectedName]: result.report }));
    }).catch(failure => {
      if (!cancelled && generation.current === request) setError(failure instanceof Error ? failure.message : 'Could not inspect this skill.');
    }).finally(() => { if (!cancelled && generation.current === request) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [catalog, selectedName, reports, refresh]);

  const runChecks = useCallback(async () => {
    if (!catalog || !selectedName || checking.current || !reports[selectedName]?.canCheck) return;
    const name = selectedName;
    const request = generation.current;
    checking.current = true; onCheckingChange?.(true); setCheckingName(name); setError('');
    try {
      const result = await window.agentApi.checkSkill(name);
      if (generation.current !== request) return;
      if (result.scope !== catalog.scope) { void refresh(); return; }
      setReports(previous => ({ ...previous, [name]: result.report }));
    } catch (failure) {
      if (generation.current === request) setError(failure instanceof Error ? failure.message : 'Could not run skill checks.');
    } finally { checking.current = false; onCheckingChange?.(false); if (mounted.current) setCheckingName(null); }
  }, [catalog, selectedName, reports, onCheckingChange, refresh]);

  const skills = useMemo(() => {
    const search = query.trim().toLowerCase();
    return (catalog?.skills ?? []).filter(skill => `${skill.name} ${skill.description}`.toLowerCase().includes(search))
      .map(skill => ({ ...skill, status: reports[skill.name]?.status ?? skill.status }));
  }, [catalog, query, reports]);

  return {
    role: catalog?.role ?? '', skills, selectedName, selectSkill: setSelectedName,
    report: reports[selectedName], query, setQuery, loading, detailLoading, checkingName,
    error, refresh, runChecks,
  };
}
