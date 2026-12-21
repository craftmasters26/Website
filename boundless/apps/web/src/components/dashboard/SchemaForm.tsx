'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button, Input, Select, Textarea, Toggle } from '@/components/ui/primitives';
import { CrossIcon } from '@/components/ui/icons';
import type { Dict } from '@/lib/i18n';
import { blank, channelChoices, label, roleChoices, withKey, type Directory, type Node, type Problem } from '@/lib/dashboard/form';

export interface FormContext {
  t: Dict['dash'];
  directory: Directory | null;
  userId: string;
  disabled: boolean;
  problems: Record<string, Problem>;
  /** A JSON box that does not parse blocks saving. */
  setBroken: (path: string, broken: boolean) => void;
}
const Ctx = createContext<FormContext | null>(null);
export const FormProvider = Ctx.Provider;
const useForm = (): FormContext => {
  const c = useContext(Ctx);
  if (!c) throw new Error('SchemaForm used outside FormProvider');
  return c;
};

interface Props { node: Node; value: unknown; onChange: (next: unknown) => void; path: string; name: string }

const rec = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const errorText = (f: FormContext, path: string): string | undefined => (f.problems[path] ? f.t.problems[f.problems[path]] : undefined);
const wide = (n: Node): boolean => n.t === 'object' || n.t === 'list' || n.t === 'map' || n.t === 'json' || n.t === 'schedule' || (n.t === 'text' && Boolean(n.multiline));

function choicesFor(node: Node, dir: Directory | null): Array<{ value: string; label: string }> | null {
  if (!dir) return null;
  if (node.t === 'channel') return channelChoices(dir, node.channels);
  if (node.t === 'role') return roleChoices(dir);
  return null;
}

/** One channel, role or id. Falls back to typing the id when the bot could not list the server's names. */
function Picker({ node, value, onChange, path, name }: Props) {
  const f = useForm();
  const choices = choicesFor(node, f.directory);
  const current = typeof value === 'string' ? value : '';
  const empty = node.nullable || node.optional ? null : '';
  if (!choices) {
    return <Input label={name} value={current} inputMode="numeric" disabled={f.disabled} error={errorText(f, path)} onChange={(e) => onChange(e.target.value.trim() === '' ? empty : e.target.value.trim())} />;
  }
  const options = [{ value: '', label: node.nullable || node.optional ? f.t.none : f.t.choose }, ...choices];
  if (current && !choices.some((c) => c.value === current)) options.push({ value: current, label: `${f.t.unknownItem} (${current})` });
  return <Select label={name} value={current} options={options} disabled={f.disabled} error={errorText(f, path)} onChange={(e) => onChange(e.target.value === '' ? empty : e.target.value)} />;
}

/** Many channels or roles: removable chips and a menu to add another. */
function MultiPicker({ choices, value, onChange, path, name, max }: { choices: Array<{ value: string; label: string }>; value: unknown; onChange: (v: unknown) => void; path: string; name: string; max?: number }) {
  const f = useForm();
  const selected = Array.isArray(value) ? (value as string[]) : [];
  const names = new Map(choices.map((c) => [c.value, c.label]));
  const full = max !== undefined && selected.length >= max;
  return (
    <div className="flex flex-col gap-2">
      <Select label={name} value="" disabled={f.disabled || full} error={errorText(f, path)}
        options={[{ value: '', label: f.t.addItem }, ...choices.filter((c) => !selected.includes(c.value))]}
        onChange={(e) => { if (e.target.value) onChange([...selected, e.target.value]); }} />
      {selected.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {selected.map((id) => (
            <li key={id} className="flex items-center gap-1 rounded-full border border-edge bg-raised py-1 pl-3 pr-1 text-step--1">
              {names.get(id) ?? id}
              <button type="button" disabled={f.disabled} aria-label={`${f.t.remove}: ${names.get(id) ?? id}`} onClick={() => onChange(selected.filter((x) => x !== id))} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"><CrossIcon width={14} height={14} /></button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function JsonBox({ node, value, onChange, path, name }: Props) {
  const f = useForm();
  const [text, setText] = useState(() => JSON.stringify(value ?? node.def ?? {}, null, 2));
  const [bad, setBad] = useState(false);
  return (
    <Textarea label={name} hint={f.t.jsonHint} rows={4} className="font-mono" value={text} disabled={f.disabled} error={bad ? f.t.jsonInvalid : undefined}
      onChange={(e) => {
        setText(e.target.value);
        try { onChange(JSON.parse(e.target.value)); setBad(false); f.setBroken(path, false); }
        catch { setBad(true); f.setBroken(path, true); }
      }} />
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (ms: number) => { const d = new Date(ms); return Number.isFinite(ms) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; };

/** When a timed message is posted: every N minutes, a cron line, or once. */
function Schedule({ value, onChange, name }: Props) {
  const f = useForm();
  const s = rec(value);
  const kind = typeof s.kind === 'string' ? s.kind : 'interval';
  return (
    <fieldset className="grid min-w-0 gap-4 md:grid-cols-2">
      <Select label={name} value={kind} disabled={f.disabled} options={(['interval', 'cron', 'once'] as const).map((k) => ({ value: k, label: f.t.schedule[k] }))}
        onChange={(e) => onChange(e.target.value === 'cron' ? { kind: 'cron', expr: '0 12 * * *' } : e.target.value === 'once' ? { kind: 'once', at: Date.now() + 3_600_000 } : { kind: 'interval', everyMinutes: 60 })} />
      {kind === 'cron' ? <Input label={f.t.schedule.expr} value={String(s.expr ?? '')} disabled={f.disabled} onChange={(e) => onChange({ kind: 'cron', expr: e.target.value })} />
        : kind === 'once' ? <Input label={f.t.schedule.at} type="datetime-local" value={toLocalInput(Number(s.at))} disabled={f.disabled} onChange={(e) => { const at = new Date(e.target.value).getTime(); if (Number.isFinite(at)) onChange({ kind: 'once', at }); }} />
        : <Input label={f.t.schedule.every} type="number" min={1} value={String(s.everyMinutes ?? '')} disabled={f.disabled} onChange={(e) => onChange({ kind: 'interval', everyMinutes: Number(e.target.value) })} />}
    </fieldset>
  );
}

export function ObjectFields({ node, value, onChange, path }: { node: Node; value: unknown; onChange: (v: unknown) => void; path: string }) {
  if (node.t !== 'object') return null;
  const obj = rec(value);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {node.fields.filter((x) => x.node.t !== 'auto').map((x) => (
        <div key={x.key} className={wide(x.node) ? 'md:col-span-2' : undefined}>
          <Field node={x.node} name={label(x.key)} path={path ? `${path}.${x.key}` : x.key} value={obj[x.key]} onChange={(v) => onChange(withKey(obj, x.key, v))} />
        </div>
      ))}
    </div>
  );
}

const itemTitle = (item: unknown, i: number): string => {
  const o = rec(item);
  const named = [o.name, o.title, o.label, o.id].find((v) => typeof v === 'string' && v !== '');
  return typeof named === 'string' ? named : `#${i + 1}`;
};

const Group = ({ name, children }: { name: string; children: ReactNode }) => (
  <fieldset className="flex min-w-0 flex-col gap-4 rounded-panel border border-line bg-raised/20 p-4">
    <legend className="px-1.5 text-step--1 font-semibold">{name}</legend>
    {children}
  </fieldset>
);

function List({ node, value, onChange, path, name }: Props) {
  const f = useForm();
  if (node.t !== 'list') return null;
  const items = Array.isArray(value) ? value : [];
  const item = node.item;
  const choices = choicesFor(item, f.directory);
  if (choices) return <MultiPicker choices={choices} value={items} onChange={onChange} path={path} name={name} max={node.max} />;
  if (item.t === 'enum') {
    return (
      <Group name={name}>
        <div className="flex flex-wrap gap-4">
          {item.options.map((o) => <Toggle key={o} label={label(o)} checked={items.includes(o)} disabled={f.disabled} onChange={(on) => onChange(on ? [...items, o] : items.filter((x) => x !== o))} />)}
        </div>
      </Group>
    );
  }
  const full = node.max !== undefined && items.length >= node.max;
  const set = (i: number, v: unknown) => onChange(items.map((x, j) => (j === i ? v : x)));
  const remove = (i: number) => onChange(items.filter((_, j) => j !== i));
  return (
    <Group name={node.max !== undefined ? `${name} (${items.length} / ${node.max})` : name}>
      {items.map((it, i) => {
        // The index is part of the key so a removed row never leaves its text behind in the next one.
        const key = `${(rec(it).id as string | undefined) ?? ''}:${i}:${items.length}`;
        if (item.t !== 'object') {
          return (
            <div key={key} className="flex items-end gap-2">
              <div className="flex-1"><Field node={item} name={`${name} ${i + 1}`} path={`${path}.${i}`} value={it} onChange={(v) => set(i, v)} /></div>
              <Button variant="secondary" disabled={f.disabled} onClick={() => remove(i)}>{f.t.remove}</Button>
            </div>
          );
        }
        return (
          <details key={(rec(it).id as string | undefined) ?? i} className="rounded-control border border-edge bg-surface" open={items.length === 1 || Object.keys(f.problems).some((p) => p.startsWith(`${path}.${i}.`))}>
            <summary className="min-h-11 cursor-pointer select-none rounded-control px-4 py-3 font-semibold transition-colors hover:bg-raised/60">{itemTitle(it, i)}</summary>
            <div className="flex flex-col gap-4 border-t border-line p-4">
              <ObjectFields node={item} value={it} path={`${path}.${i}`} onChange={(v) => set(i, v)} />
              <div><Button variant="secondary" disabled={f.disabled} onClick={() => remove(i)}>{f.t.remove}</Button></div>
            </div>
          </details>
        );
      })}
      <div><Button variant="secondary" disabled={f.disabled || full} onClick={() => onChange([...items, blank(item, { userId: f.userId, now: Date.now() })])}>{f.t.addItem}</Button></div>
    </Group>
  );
}

/** A fixed set of named entries (log categories, AutoMod rules): each is left on the default until customised. */
function MapFields({ node, value, onChange, path, name }: Props) {
  const f = useForm();
  if (node.t !== 'map') return null;
  const obj = rec(value);
  return (
    <Group name={name}>
      {node.keys.map((k) => {
        const on = k in obj;
        return (
          <div key={k} className="flex flex-col gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold">{label(k)}</span>
              <Toggle label={f.t.customise} checked={on} disabled={f.disabled} onChange={(next) => onChange(withKey(obj, k, next ? blank({ ...node.value, optional: false }, { userId: f.userId, now: Date.now() }) : undefined))} />
            </div>
            {on ? <ObjectFields node={node.value} value={obj[k]} path={`${path}.${k}`} onChange={(v) => onChange(withKey(obj, k, v))} /> : null}
          </div>
        );
      })}
    </Group>
  );
}

export function Field(props: Props) {
  const f = useForm();
  const { node, value, onChange, path, name } = props;
  const err = errorText(f, path);
  switch (node.t) {
    case 'auto': return null;
    case 'key': return <Input label={name} value={String(value ?? '')} readOnly />;
    case 'boolean': {
      // An optional switch that has never been set follows the bot's default: shown as such, not as "off".
      return <div className="flex h-full items-center"><Toggle label={value === undefined ? `${name} (${f.t.defaultValue})` : name} checked={Boolean(value)} disabled={f.disabled} onChange={onChange} /></div>;
    }
    case 'number':
      return <Input label={name} type="number" value={typeof value === 'number' ? String(value) : ''} min={node.min} max={node.max} step={node.int ? 1 : 'any'} disabled={f.disabled} error={err}
        hint={node.min !== undefined && node.max !== undefined ? `${node.min} – ${node.max}` : undefined}
        onChange={(e) => onChange(e.target.value === '' ? (node.optional ? undefined : node.nullable ? null : undefined) : Number(e.target.value))} />;
    case 'text': {
      const common = { label: name, value: typeof value === 'string' ? value : '', maxLength: node.max, disabled: f.disabled, error: err };
      const change = (text: string) => onChange(text === '' && node.optional ? undefined : text === '' && node.nullable ? null : text);
      return node.multiline ? <Textarea {...common} rows={4} onChange={(e) => change(e.target.value)} /> : <Input {...common} onChange={(e) => change(e.target.value)} />;
    }
    case 'enum': {
      const options = node.options.map((o) => ({ value: o, label: label(o) }));
      if (node.optional || node.nullable) options.unshift({ value: '', label: f.t.defaultValue });
      return <Select label={name} value={typeof value === 'string' ? value : ''} options={options} disabled={f.disabled} error={err} onChange={(e) => onChange(e.target.value === '' ? (node.optional ? undefined : null) : e.target.value)} />;
    }
    case 'color': {
      const hex = typeof value === 'number' ? `#${value.toString(16).padStart(6, '0')}` : '#5b8cff';
      return (
        <div className="flex items-end gap-2">
          <div className="flex-1"><Input label={name} type="color" value={hex} disabled={f.disabled} onChange={(e) => onChange(parseInt(e.target.value.slice(1), 16))} hint={typeof value === 'number' ? hex : f.t.defaultValue} /></div>
          {node.nullable && value !== null ? <Button variant="secondary" disabled={f.disabled} onClick={() => onChange(null)}>{f.t.defaultValue}</Button> : null}
        </div>
      );
    }
    case 'channel':
    case 'role':
    case 'id': return <Picker {...props} />;
    case 'schedule': return <Schedule {...props} />;
    case 'json': return <JsonBox {...props} />;
    case 'list': return <List {...props} />;
    case 'map': return <MapFields {...props} />;
    case 'object': return <Group name={name}><ObjectFields node={node} value={value} path={path} onChange={onChange} /></Group>;
  }
}
