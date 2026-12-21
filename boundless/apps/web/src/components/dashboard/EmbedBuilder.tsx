'use client';
import { useState } from 'react';
import { Button, Input, Textarea } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';

interface Field { name: string; value: string }
const HEX = /^#?[0-9a-fA-F]{6}$/;

/** The JSON a Discord embed needs, with Discord's size limits applied. Exported for tests. */
export function embedJson(e: { title: string; description: string; color: string; footer: string; fields: Field[] }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (e.title.trim()) out.title = e.title.slice(0, 256);
  if (e.description.trim()) out.description = e.description.slice(0, 4096);
  if (HEX.test(e.color)) out.color = parseInt(e.color.replace('#', ''), 16);
  if (e.footer.trim()) out.footer = { text: e.footer.slice(0, 2048) };
  const fields = e.fields.filter((f) => f.name.trim() && f.value.trim()).slice(0, 25).map((f) => ({ name: f.name.slice(0, 256), value: f.value.slice(0, 1024), inline: false }));
  if (fields.length) out.fields = fields;
  return out;
}

/** Visual embed builder with a live preview. Nothing is sent from here: the person copies the JSON. */
export function EmbedBuilder({ t, defaultColor }: { t: Dict['dash']; defaultColor: string }) {
  const [title, setTitle] = useState(''); const [description, setDescription] = useState('');
  const [color, setColor] = useState(HEX.test(defaultColor) ? defaultColor : '#5B8CFF'); const [footer, setFooter] = useState('');
  const [fields, setFields] = useState<Field[]>([]); const [copied, setCopied] = useState(false);
  const json = embedJson({ title, description, color, footer, fields });
  const bar = HEX.test(color) ? (color.startsWith('#') ? color : `#${color}`) : '#5B8CFF';
  const setField = (i: number, patch: Partial<Field>) => setFields((f) => f.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  async function copy() { try { await navigator.clipboard.writeText(JSON.stringify(json, null, 2)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked: the JSON is still selectable below */ } }
  return (
    <section className="grid min-w-0 gap-6 lg:grid-cols-2" aria-label={t.embedTitle}>
      <div className="flex flex-col gap-4">
        <p className="text-muted">{t.embedHint}</p>
        <Input label={t.embedTitle} value={title} maxLength={256} onChange={(e) => setTitle(e.target.value)} />
        <Textarea label={t.embedDescription} value={description} rows={5} maxLength={4096} onChange={(e) => setDescription(e.target.value)} />
        <Input label={t.embedColor} value={color} error={HEX.test(color) ? undefined : t.valueInvalid} onChange={(e) => setColor(e.target.value)} />
        <Input label={t.embedFooter} value={footer} maxLength={2048} onChange={(e) => setFooter(e.target.value)} />
        {fields.map((f, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4">
            <Input label={t.fieldName} value={f.name} maxLength={256} onChange={(e) => setField(i, { name: e.target.value })} />
            <Input label={t.fieldValue} value={f.value} maxLength={1024} onChange={(e) => setField(i, { value: e.target.value })} />
            <Button variant="secondary" onClick={() => setFields((all) => all.filter((_, j) => j !== i))}>{t.removeField}</Button>
          </div>
        ))}
        {fields.length < 25 ? <Button variant="secondary" onClick={() => setFields((all) => [...all, { name: '', value: '' }])}>{t.addField}</Button> : null}
      </div>
      <div className="flex flex-col gap-4">
        <h3 className="text-step-0 font-semibold">{t.preview}</h3>
        <div className="rounded-panel border border-line bg-surface p-4 shadow-card" style={{ borderLeft: `4px solid ${bar}` }} aria-live="polite">
          {title ? <p className="font-bold">{title}</p> : null}
          {description ? <p className="mt-1 whitespace-pre-wrap">{description}</p> : null}
          {fields.filter((f) => f.name || f.value).map((f, i) => <div key={i} className="mt-3"><p className="font-semibold">{f.name}</p><p className="whitespace-pre-wrap text-muted">{f.value}</p></div>)}
          {footer ? <p className="mt-3 text-step--1 text-muted">{footer}</p> : null}
        </div>
        <pre className="quiet-scroll max-h-72 overflow-auto rounded-control border border-line bg-surface p-3 font-mono text-step--1">{JSON.stringify(json, null, 2)}</pre>
        <Button variant="primary" onClick={() => void copy()}>{copied ? t.copied : t.copyJson}</Button>
      </div>
    </section>
  );
}
