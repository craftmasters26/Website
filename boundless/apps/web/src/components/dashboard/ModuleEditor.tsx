'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ConfigField } from '@boundless/shared';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { Button, Input, Select, Textarea, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { buildPatch, getIn, parseFieldInput, parseJsonSetting, pathKey, type Edit } from '@/lib/dashboard/patch';
import { useSubmit } from './useSubmit';

export interface UsageRow { label: string; used: number | null; max: number }
interface Props {
  guildId: string; csrf: string; t: Dict['dash'];
  /** `module` edits one module's settings; `core` edits the server-wide ones (language, log channel). */
  target: 'module' | 'core'; module: string; title: string;
  enabled: boolean; config: Record<string, unknown>; fields: ConfigField[]; complex: string[];
  locked: boolean; usage: UsageRow[]; children?: ReactNode;
}

const humanize = (path: string[]): string => path.map((p) => p.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').toLowerCase()).join(' › ');
const asText = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** Settings of one module: enable switch, schema-driven fields, list settings as checked JSON, limits, and the unsaved-changes bar. */
export function ModuleEditor(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<Record<string, string | boolean>>({});
  const [enabled, setEnabled] = useState(p.enabled);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);

  const original = (f: ConfigField): string | boolean => (f.kind === 'boolean' ? Boolean(f.value) : asText(f.value));
  const set = (key: string, orig: string | boolean, next: string | boolean) => setDraft((d) => { const n = { ...d }; if (next === orig) delete n[key]; else n[key] = next; return n; });

  const edits: Edit[] = []; const errors: Record<string, string> = {};
  for (const f of p.fields) {
    const k = pathKey(f.path); const d = draft[k];
    if (d === undefined) continue;
    if (f.kind === 'boolean') { edits.push({ path: f.path, value: d }); continue; }
    const r = parseFieldInput(f.kind, String(d), f.nullable, { min: f.min, max: f.max, int: f.int });
    if (r.ok) edits.push({ path: f.path, value: r.value }); else errors[k] = t.valueInvalid;
  }
  for (const key of p.complex) {
    const d = draft[`json:${key}`];
    if (typeof d !== 'string') continue;
    const r = parseJsonSetting(d);
    if (r.ok) edits.push({ path: [key], value: r.value }); else errors[`json:${key}`] = t.jsonInvalid;
  }
  const patch = buildPatch(p.config, edits);
  const settingsDirty = Object.keys(draft).length > 0;
  const dirty = settingsDirty || enabled !== p.enabled;
  const blocked = Object.keys(errors).length > 0 || p.locked;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled && p.target === 'module') ok = (await submit(p.module, { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit(p.target === 'core' ? 'core' : p.module, p.target === 'core' ? { kind: 'core.config', patch } : { kind: 'module.config', patch })) === 'applied';
    if (ok) { setDraft({}); router.refresh(); }
  }
  const discard = () => { setDraft({}); setEnabled(p.enabled); };
  const rowLabels = { enabled: t.on, disabled: t.off, usage: '{used} / {max}', locked: t.locked };

  return (
    <div className="flex flex-col gap-8">
      {p.target === 'module' ? (
        <section aria-label={p.title}>
          <FeatureRow label={p.title} description={p.locked ? t.lockedBody : undefined} status={enabled ? { kind: 'enabled' } : { kind: 'disabled' }} locked={p.locked} labels={rowLabels}
            control={<Toggle checked={enabled} onChange={setEnabled} label={t.moduleOn} hideLabel disabled={p.locked || busy} />} />
        </section>
      ) : null}

      {p.usage.length > 0 ? (
        <section aria-labelledby="limits-h"><h2 id="limits-h" className="mb-2 text-step-1 font-semibold">{t.usageTitle}</h2>
          {p.usage.map((u) => u.used === null
            ? <div key={u.label} className="flex items-center justify-between border-b border-line py-3.5 last:border-b-0"><span className="font-semibold">{u.label}</span><span className="rounded-full border border-line px-3 py-1 font-mono text-step--1">max {u.max}</span></div>
            : <FeatureRow key={u.label} label={u.label} status={{ kind: 'count', used: u.used, max: u.max }} labels={rowLabels} />)}
        </section>
      ) : null}

      {p.children}

      {p.fields.length > 0 || p.complex.length > 0 ? (
        <section aria-labelledby="settings-h" className="flex flex-col gap-4">
          <h2 id="settings-h" className="text-step-1 font-semibold">{t.settingsTitle}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {p.fields.map((f) => {
              const k = pathKey(f.path); const val = draft[k] ?? original(f); const label = humanize(f.path);
              if (f.kind === 'boolean') return <div key={k} className="flex items-center"><Toggle checked={Boolean(val)} onChange={(n) => set(k, original(f), n)} label={label} disabled={p.locked} /></div>;
              if (f.kind === 'enum') return <Select key={k} label={label} value={String(val)} disabled={p.locked} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} onChange={(e) => set(k, original(f), e.target.value)} />;
              return <Input key={k} label={label} value={String(val)} disabled={p.locked} error={errors[k]} inputMode={f.kind === 'number' ? 'decimal' : undefined} onChange={(e) => set(k, original(f), e.target.value)} hint={f.kind === 'number' && (f.min !== undefined || f.max !== undefined) ? `${f.min ?? ''} – ${f.max ?? ''}` : undefined} />;
            })}
          </div>
          {p.complex.length > 0 ? <p className="text-step--1 text-muted">{t.listHint}</p> : null}
          {p.complex.map((key) => {
            const k = `json:${key}`; const base = JSON.stringify(getIn(p.config, [key]) ?? null, null, 2);
            return <Textarea key={k} label={humanize([key])} rows={8} className="font-mono" value={typeof draft[k] === 'string' ? String(draft[k]) : base} disabled={p.locked} error={errors[k]} onChange={(e) => set(k, base, e.target.value)} />;
          })}
        </section>
      ) : p.target === 'module' ? <p className="text-muted">{t.notRegistered}</p> : null}

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={discard} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={blocked || busy}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
