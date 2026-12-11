'use client';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { Button, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { changedKeys, problems as findProblems, type Directory, type Node } from '@/lib/dashboard/form';
import { FormProvider, ObjectFields } from './SchemaForm';
import { useSubmit } from './useSubmit';

export interface UsageRow { label: string; used: number | null; max: number }
interface Props {
  guildId: string; csrf: string; userId: string; t: Dict['dash'];
  /** `module` edits one module's settings; `core` edits the server-wide ones (language, log channel). */
  target: 'module' | 'core'; module: string; title: string;
  enabled: boolean; config: Record<string, unknown>; tree: Node | null; directory: Directory | null;
  locked: boolean; usage: UsageRow[]; note?: string; children?: ReactNode;
  /** The page already has its own switch for the module: draw only the form. */
  compact?: boolean;
}

/** Settings of one module: enable switch, a form drawn from the bot's schema, limits, and the unsaved-changes bar. */
export function ModuleEditor(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<Record<string, unknown>>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const [broken, setBrokenPaths] = useState<readonly string[]>([]);
  const [version, setVersion] = useState(0);
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as Record<string, unknown>); setBrokenPaths([]); setVersion((v) => v + 1); }, [saved]);
  const setBroken = useCallback((path: string, bad: boolean) => setBrokenPaths((all) => (bad === all.includes(path) ? all : bad ? [...all, path] : all.filter((x) => x !== path))), []);

  const patch = changedKeys(p.config, draft);
  // Only what is about to be sent is checked, so an old oddity elsewhere never blocks an unrelated change.
  const found = p.tree ? findProblems(p.tree, draft) : {};
  const errors = Object.fromEntries(Object.entries(found).filter(([path]) => (path.split('.')[0] ?? '') in patch));
  const dirty = Object.keys(patch).length > 0 || broken.length > 0 || enabled !== p.enabled;
  const blocked = Object.keys(errors).length > 0 || broken.length > 0 || p.locked;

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
    if (ok) router.refresh();
  }
  const discard = () => { setDraft(p.config); setEnabled(p.enabled); setBrokenPaths([]); setVersion((v) => v + 1); };
  const rowLabels = { enabled: t.on, disabled: t.off, usage: '{used} / {max}', locked: t.locked };
  const hasSettings = p.tree?.t === 'object' && p.tree.fields.some((f) => f.node.t !== 'auto');

  return (
    <div className="flex flex-col gap-8">
      {p.target === 'module' && !p.compact ? (
        <section aria-label={p.title}>
          <FeatureRow label={p.title} description={p.locked ? t.lockedBody : undefined} status={enabled ? { kind: 'enabled' } : { kind: 'disabled' }} locked={p.locked} labels={rowLabels}
            control={<Toggle checked={enabled} onChange={setEnabled} label={t.moduleOn} hideLabel disabled={p.locked || busy} />} />
        </section>
      ) : null}

      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}

      {p.usage.length > 0 ? (
        <section aria-labelledby="limits-h"><h2 id="limits-h" className="mb-2 text-step-1 font-semibold">{t.usageTitle}</h2>
          {p.usage.map((u) => u.used === null
            ? <div key={u.label} className="flex items-center justify-between border-b border-line py-3.5 last:border-b-0"><span className="font-semibold">{u.label}</span><span className="rounded-full border border-line px-3 py-1 font-mono text-step--1">max {u.max}</span></div>
            : <FeatureRow key={u.label} label={u.label} status={{ kind: 'count', used: u.used, max: u.max }} labels={rowLabels} />)}
        </section>
      ) : null}

      {p.children}

      {p.tree && hasSettings ? (
        <section aria-labelledby="settings-h" className="flex flex-col gap-4">
          <h2 id="settings-h" className="text-step-1 font-semibold">{t.settingsTitle}</h2>
          {p.directory ? null : <p className="text-step--1 text-warn">{t.noDirectory}</p>}
          <FormProvider value={{ t, directory: p.directory, userId: p.userId, disabled: p.locked || busy, problems: errors, setBroken }}>
            <ObjectFields key={version} node={p.tree} value={draft} path="" onChange={(v) => setDraft(v as Record<string, unknown>)} />
          </FormProvider>
        </section>
      ) : p.target === 'module' ? <p className="text-muted">{t.notRegistered}</p> : null}

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{Object.keys(errors).length > 0 ? t.fixFirst : t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={discard} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={blocked || busy}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
