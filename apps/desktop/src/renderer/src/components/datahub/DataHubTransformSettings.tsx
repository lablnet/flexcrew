import { dataHubApi } from '../../lib/dataHubApi.js';
import { useEffect, useState } from 'react';
import type {
  TemplateTransforms,
  FieldTransformRule,
  FieldTransformOp,
  TransformOpType,
} from '@flexcrew/core/types/datahubTransforms.js';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import { applyFieldTransform } from '@flexcrew/core/services/datahub/transforms/transforms.js';

/**
 * Configure deterministic post-extraction normalization rules with live preview and revision safety.
 */
export function DataHubTransformSettings({
  id,
  sessionName,
  onSaved,
}: {
  id: string;
  sessionName: string;
  onSaved(template: ExtractionTemplate): void;
}) {
  const [settings, setSettings] = useState<Awaited<
    ReturnType<typeof dataHubApi.getTransformSettings>
  > | null>(null);
  const [transforms, setTransforms] = useState<TemplateTransforms | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Playground state for testing
  const [testField, setTestField] = useState('');
  const [testInput, setTestInput] = useState('$ 1,299.00 / mo');

  useEffect(() => {
    let active = true;
    void dataHubApi
      .getTransformSettings(id)
      .then((value) => {
        if (active) {
          setSettings(value);
          setTransforms(value.transforms);
          if (value.fields.length > 0) {
            setTestField(value.fields[0]);
          }
        }
      })
      .catch((err) => {
        if (active) setError(String(err));
      });
    return () => {
      active = false;
    };
  }, [id]);

  const save = async () => {
    if (!transforms || !settings) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const template = await dataHubApi.saveTransformSettings(
        sessionName,
        id,
        transforms,
        settings.revision
      );
      const next = await dataHubApi.getTransformSettings(id);
      setSettings(next);
      setTransforms(next.transforms);
      setSaved(true);
      onSaved(template);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!settings || !transforms) {
    return (
      <div className="p-4 text-xs text-subtle-muted">
        {error ? <p className="text-red-300">{error}</p> : 'Loading cleaning rules…'}
      </div>
    );
  }

  const addRule = (field: string) => {
    if (!field || transforms.rules.some((r) => r.field === field)) return;
    const newRule: FieldTransformRule = {
      field,
      transforms: [{ op: 'strip_whitespace' }],
    };
    setTransforms({
      ...transforms,
      rules: [...transforms.rules, newRule],
    });
    setSaved(false);
  };

  const removeRule = (field: string) => {
    setTransforms({
      ...transforms,
      rules: transforms.rules.filter((r) => r.field !== field),
    });
    setSaved(false);
  };

  const addOpToRule = (fieldIndex: number, op: TransformOpType) => {
    const rules = [...transforms.rules];
    const rule = { ...rules[fieldIndex] };
    const defaultOp: FieldTransformOp =
      op === 'parse_number'
        ? { op, decimalSeparator: '.' }
        : op === 'regex_extract'
          ? { op, pattern: '', group: 1 }
          : op === 'replace'
            ? { op, pattern: '', replacement: '', isRegex: false }
            : op === 'default_value'
              ? { op, fallback: '' }
              : { op };

    rule.transforms = [...rule.transforms, defaultOp];
    rules[fieldIndex] = rule;
    setTransforms({ ...transforms, rules });
    setSaved(false);
  };

  const removeOpFromRule = (fieldIndex: number, opIndex: number) => {
    const rules = [...transforms.rules];
    const rule = { ...rules[fieldIndex] };
    rule.transforms = rule.transforms.filter((_, idx) => idx !== opIndex);
    if (rule.transforms.length === 0) {
      rules.splice(fieldIndex, 1);
    } else {
      rules[fieldIndex] = rule;
    }
    setTransforms({ ...transforms, rules });
    setSaved(false);
  };

  const updateOpInRule = (
    fieldIndex: number,
    opIndex: number,
    patch: Partial<FieldTransformOp>
  ) => {
    const rules = [...transforms.rules];
    const rule = { ...rules[fieldIndex] };
    const transformList = [...rule.transforms];
    transformList[opIndex] = { ...transformList[opIndex], ...patch };
    rule.transforms = transformList;
    rules[fieldIndex] = rule;
    setTransforms({ ...transforms, rules });
    setSaved(false);
  };

  // Compute live test output
  const testRule = transforms.rules.find((r) => r.field === testField);
  let liveOutput: unknown = testInput;
  if (testRule) {
    for (const op of testRule.transforms) {
      liveOutput = applyFieldTransform(liveOutput, op);
    }
  }

  const unusedFields = settings.fields.filter(
    (f) => !transforms.rules.some((r) => r.field === f)
  );

  return (
    <section aria-label="Field cleaning settings" className="p-4 flex-1 overflow-auto text-xs space-y-4">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div>
          <h3 className="font-semibold text-white">Post-Extraction Normalization</h3>
          <p className="text-subtle-muted text-micro mt-0.5">
            Clean and normalize messy web text automatically before storage and quality checks.
          </p>
        </div>
        <label className="flex items-center gap-2 cursor-pointer text-xs">
          <input
            type="checkbox"
            checked={transforms.enabled}
            onChange={(e) => {
              setTransforms({ ...transforms, enabled: e.target.checked });
              setSaved(false);
            }}
            className="accent-blue-500"
          />
          <span className="font-medium text-white">Enable Cleaning</span>
        </label>
      </div>

      {/* Rules list */}
      <div className="space-y-4">
        {transforms.rules.map((rule, ruleIdx) => (
          <div
            key={rule.field}
            className="border border-white/10 rounded bg-surface-panel p-3 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-blue-300 font-semibold">{rule.field}</span>
              <button
                type="button"
                onClick={() => removeRule(rule.field)}
                className="text-red-400 hover:text-red-300 text-micro"
              >
                Remove Field
              </button>
            </div>

            {/* Transform pipeline steps */}
            <div className="space-y-2">
              {rule.transforms.map((op, opIdx) => (
                <div
                  key={opIdx}
                  className="flex items-center gap-2 bg-surface-hover p-2 rounded text-micro flex-wrap"
                >
                  <span className="text-subtle-muted font-mono text-2xs w-4">{opIdx + 1}.</span>
                  <select
                    value={op.op}
                    onChange={(e) =>
                      updateOpInRule(ruleIdx, opIdx, { op: e.target.value as TransformOpType })
                    }
                    className="bg-surface-panel border border-white/10 rounded px-2 py-1 text-white"
                  >
                    <option value="strip_whitespace">Strip Whitespace</option>
                    <option value="parse_number">Parse Number</option>
                    <option value="lowercase">Lowercase</option>
                    <option value="uppercase">Uppercase</option>
                    <option value="regex_extract">Regex Extract</option>
                    <option value="replace">Text Replace</option>
                    <option value="default_value">Default Fallback</option>
                  </select>

                  {/* Op specific parameters */}
                  {op.op === 'parse_number' && (
                    <label className="flex items-center gap-1.5 text-subtle-muted">
                      Decimal:
                      <select
                        value={op.decimalSeparator ?? '.'}
                        onChange={(e) =>
                          updateOpInRule(ruleIdx, opIdx, {
                            decimalSeparator: e.target.value as '.' | ',',
                          })
                        }
                        className="bg-surface-panel border border-white/10 rounded px-1.5 py-0.5 text-white"
                      >
                        <option value=".">Dot (.)</option>
                        <option value=",">Comma (,)</option>
                      </select>
                    </label>
                  )}

                  {op.op === 'regex_extract' && (
                    <>
                      <input
                        type="text"
                        placeholder="Pattern (e.g. SKU-([0-9]+))"
                        value={op.pattern ?? ''}
                        onChange={(e) =>
                          updateOpInRule(ruleIdx, opIdx, { pattern: e.target.value })
                        }
                        className="bg-surface-panel border border-white/10 rounded px-2 py-1 text-white flex-1 min-w-[120px]"
                      />
                      <label className="flex items-center gap-1 text-subtle-muted">
                        Group:
                        <input
                          type="number"
                          min={0}
                          max={9}
                          value={op.group ?? 1}
                          onChange={(e) =>
                            updateOpInRule(ruleIdx, opIdx, {
                              group: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-12 bg-surface-panel border border-white/10 rounded px-1.5 py-0.5 text-white"
                        />
                      </label>
                    </>
                  )}

                  {op.op === 'replace' && (
                    <>
                      <input
                        type="text"
                        placeholder="Search text"
                        value={op.pattern ?? ''}
                        onChange={(e) =>
                          updateOpInRule(ruleIdx, opIdx, { pattern: e.target.value })
                        }
                        className="bg-surface-panel border border-white/10 rounded px-2 py-1 text-white flex-1 min-w-[80px]"
                      />
                      <input
                        type="text"
                        placeholder="Replace with"
                        value={op.replacement ?? ''}
                        onChange={(e) =>
                          updateOpInRule(ruleIdx, opIdx, { replacement: e.target.value })
                        }
                        className="bg-surface-panel border border-white/10 rounded px-2 py-1 text-white flex-1 min-w-[80px]"
                      />
                      <label className="flex items-center gap-1 text-subtle-muted">
                        <input
                          type="checkbox"
                          checked={op.isRegex ?? false}
                          onChange={(e) =>
                            updateOpInRule(ruleIdx, opIdx, { isRegex: e.target.checked })
                          }
                        />
                        Regex
                      </label>
                    </>
                  )}

                  {op.op === 'default_value' && (
                    <input
                      type="text"
                      placeholder="Default value if missing"
                      value={String(op.fallback ?? '')}
                      onChange={(e) =>
                        updateOpInRule(ruleIdx, opIdx, { fallback: e.target.value })
                      }
                      className="bg-surface-panel border border-white/10 rounded px-2 py-1 text-white flex-1 min-w-[100px]"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => removeOpFromRule(ruleIdx, opIdx)}
                    className="ml-auto text-subtle-muted hover:text-white"
                    title="Remove step"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => addOpToRule(ruleIdx, 'strip_whitespace')}
                className="text-micro text-blue-400 hover:text-blue-300"
              >
                + Add Step
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add new field rule */}
      {unusedFields.length > 0 && (
        <div className="flex items-center gap-2 pt-2">
          <select
            id="new-field-select"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                addRule(e.target.value);
                e.target.value = '';
              }
            }}
            className="bg-surface-panel border border-white/10 rounded px-3 py-1.5 text-white text-xs"
          >
            <option value="" disabled>
              + Add Cleaning Rule for Field…
            </option>
            {unusedFields.map((field) => (
              <option key={field} value={field}>
                {field}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Interactive Live Playground */}
      <div className="border border-white/10 rounded bg-surface-panel p-3 space-y-2 mt-4">
        <h4 className="font-semibold text-white text-xs">Live Transformer Playground</h4>
        <p className="text-subtle-muted text-micro">
          Test your pipeline on sample values to ensure your expressions produce clean output.
        </p>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-micro text-subtle-muted mb-1">
              Test with field:
              <select
                value={testField}
                onChange={(e) => setTestField(e.target.value)}
                className="block mt-1 w-full bg-surface-hover border border-white/10 rounded p-1.5 text-white"
              >
                {settings.fields.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-micro text-subtle-muted mt-2">
              Raw Sample Input:
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                className="block mt-1 w-full bg-surface-hover border border-white/10 rounded p-1.5 text-white"
              />
            </label>
          </div>
          <div>
            <span className="block text-micro text-subtle-muted mb-1">Normalized Output:</span>
            <div className="mt-1 p-2.5 rounded bg-surface-sidebar border border-white/10 font-mono text-emerald-300 min-h-[64px] flex items-center break-all">
              {liveOutput === null ? (
                <span className="text-subtle-muted italic">null</span>
              ) : (
                JSON.stringify(liveOutput)
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Error / Saved status */}
      {error && <p className="text-red-300 text-xs">{error}</p>}
      {saved && <p className="text-emerald-300 text-xs">Cleaning rules saved successfully.</p>}

      {/* Save button */}
      <div className="pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={save}
          className="rounded px-4 py-2 bg-brand hover:bg-brand-hover text-brand-on font-medium disabled:opacity-50 transition"
        >
          {busy ? 'Saving…' : 'Save Cleaning Rules'}
        </button>
      </div>
    </section>
  );
}

