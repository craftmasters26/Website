'use client';
import { useEffect, useMemo, useState } from 'react';
import { LogoMark } from '@/components/marketing/Logo';
import { ThemeToggle } from '@/components/marketing/Controls';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { CommandPalette, Drawer, Modal, ToastProvider, Tooltip, useToast, type Command } from '@/components/ui/overlay';
import { Sidebar, Tabs, DataTable } from '@/components/ui/nav';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Kbd, LoadingState, Select, Skeleton, Textarea, Toggle, type BadgeTone, type ButtonVariant } from '@/components/ui/primitives';
import { ShieldIcon } from './ShieldIcon';

const SWATCHES = ['bg', 'surface', 'raised', 'line', 'ink', 'muted', 'accent', 'sun', 'ok', 'warn', 'danger', 'info'] as const;
const STEPS: ReadonlyArray<[string, string]> = [['step--1', 'text-step--1'], ['step-0', 'text-step-0'], ['step-1', 'text-step-1'], ['step-2', 'text-step-2'], ['step-3', 'text-step-3'], ['step-4', 'text-step-4'], ['step-5', 'text-step-5']];
const TONES: BadgeTone[] = ['neutral', 'accent', 'ok', 'warn', 'danger', 'info'];
const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (<section id={id} aria-labelledby={`${id}-h`} className="border-t border-line py-10"><h2 id={`${id}-h`} className="mb-6 text-step-2">{title}</h2>{children}</section>);
}

function ToastButtons() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => toast.push({ title: 'Saved', body: 'Request sent. The bot will apply it shortly.', tone: 'info' })}>Info toast</Button>
      <Button variant="secondary" onClick={() => toast.push({ title: 'Applied', tone: 'success' })}>Success toast</Button>
      <Button variant="secondary" onClick={() => toast.push({ title: 'Refused', body: 'The bot role is below the role you tried to change.', tone: 'error' })}>Error toast</Button>
    </div>
  );
}

export function Preview() {
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState('one');
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const commands = useMemo<Command[]>(() => [
    { id: 'raid', label: 'Anti-raid', hint: 'Protection', run: () => setTab('one') },
    { id: 'tickets', label: 'Ticketing', hint: 'Server management', run: () => setTab('two') },
    { id: 'polls', label: 'Polls', hint: 'Utilities', run: () => setTab('three') },
  ], []);
  const rows = [{ id: 'a', name: 'Anti-nuke', state: 'On', uses: '1 / 5' }, { id: 'b', name: 'Starboard', state: 'Off', uses: '0 / 5' }];

  return (
    <ToastProvider>
      <div className="mx-auto max-w-page px-5 pb-24">
        <header className="flex items-center justify-between py-8">
          <div className="flex items-center gap-3"><LogoMark size={36} /><h1 className="text-step-3">Design system</h1></div>
          <div className="flex items-center gap-3"><span className="hidden text-step--1 text-muted sm:inline">Press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd></span><Button variant="secondary" size="sm" onClick={() => setPalette(true)}>Open palette</Button><ThemeToggle labelLight="Light theme" labelDark="Dark theme" /></div>
        </header>
        <p className="max-w-prose text-muted">Every component in every state. Switch the theme in the corner; all pairs are checked for WCAG AA in the tests. Nothing here mentions plans or payment, because every feature is free.</p>

        <Section id="color" title="Color tokens">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {SWATCHES.map((s) => (<li key={s} className="overflow-hidden rounded-panel border border-line"><div className="h-14" style={{ background: `rgb(var(--${s}))` }} /><p className="p-2 font-mono text-step--1">--{s}</p></li>))}
          </ul>
        </Section>

        <Section id="type" title="Typography">
          <div className="flex flex-col gap-3">{STEPS.map(([name, cls]) => (<p key={name} className={`font-display ${cls} font-bold`}>{name}: Boundless keeps the horizon open</p>))}</div>
          <p className="mt-6 max-w-prose">Body text is Public Sans at about 17px with a 1.6 line height and lines capped near 66 characters. <span className="text-muted">Muted text is for secondary information only.</span></p>
        </Section>

        <Section id="buttons" title="Buttons">
          <div className="flex flex-col gap-5">
            {VARIANTS.map((v) => (
              <div key={v} className="flex flex-wrap items-center gap-3">
                <Button variant={v}>{v}</Button><Button variant={v} size="sm">Small</Button><Button variant={v} size="lg">Large</Button><Button variant={v} disabled>Disabled</Button><Button variant={v} loading>Saving</Button>
              </div>
            ))}
          </div>
        </Section>

        <Section id="forms" title="Inputs, select, toggle">
          <div className="grid gap-6 md:grid-cols-2">
            <Input label="Server name" placeholder="My server" hint="Shown on the public leaderboard." />
            <Input label="Custom prefix" defaultValue="!!!!!!!" error="Use 1 to 5 characters." />
            <Input label="Disabled field" disabled defaultValue="Locked" />
            <Select label="Language" defaultValue="en" options={[{ value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }, { value: 'es', label: 'Español' }, { value: 'de', label: 'Deutsch' }]} />
            <Textarea label="Welcome message" defaultValue="Welcome, {user}!" hint="You can use {user} and {server}." />
            <div className="flex flex-col gap-4"><Toggle checked={on} onChange={setOn} label="Welcome messages" /><Toggle checked={false} onChange={() => undefined} label="Disabled toggle" disabled /></div>
          </div>
        </Section>

        <Section id="feature-row" title="Feature row">
          <div className="max-w-2xl rounded-panel border border-line bg-surface px-5">
            <FeatureRow label="Welcome messages" description="Greet new members in a channel." status={on ? { kind: 'enabled' } : { kind: 'disabled' }} control={<Toggle hideLabel label="Welcome messages" checked={on} onChange={setOn} />} />
            <FeatureRow label="Starboard" status={{ kind: 'disabled' }} />
            <FeatureRow label="Custom commands" status={{ kind: 'count', used: 3, max: 100 }} />
            <FeatureRow label="Active polls" description="Limit reached." status={{ kind: 'count', used: 25, max: 25 }} />
            <FeatureRow label="Anti-nuke" description="Only the owner or a security role can change this." status={{ kind: 'enabled' }} locked />
          </div>
        </Section>

        <Section id="surfaces" title="Cards, badges, tooltips">
          <div className="grid gap-4 md:grid-cols-2">
            <Card><h3 className="text-step-1">Card</h3><p className="mt-2 text-muted">A plain surface with a hairline border. No shadow.</p></Card>
            <Card className="flex flex-wrap items-center gap-2">{TONES.map((t) => (<Badge key={t} tone={t}>{t}</Badge>))}</Card>
          </div>
          <div className="mt-6 flex items-center gap-4"><Tooltip content="Opens on hover and on keyboard focus. Escape closes it."><Button variant="secondary">Hover or focus me</Button></Tooltip></div>
        </Section>

        <Section id="tabs-table" title="Tabs and table">
          <Tabs label="Example tabs" value={tab} onChange={setTab} items={[{ id: 'one', label: 'Protection', panel: <p className="text-muted">Use the arrow keys to move between tabs.</p> }, { id: 'two', label: 'Management', panel: <p className="text-muted">Home and End jump to the first and last tab.</p> }, { id: 'three', label: 'Utilities', panel: <p className="text-muted">Only the selected panel is rendered.</p> }]} />
          <div className="mt-8"><DataTable caption="Modules" rows={rows} rowKey={(r) => r.id} columns={[{ key: 'n', header: 'Module', render: (r) => r.name }, { key: 's', header: 'State', render: (r) => <Badge tone={r.state === 'On' ? 'ok' : 'neutral'}>{r.state}</Badge> }, { key: 'u', header: 'Usage', align: 'right', render: (r) => <span className="font-mono">{r.uses}</span> }]} /></div>
        </Section>

        <Section id="sidebar" title="Sidebar">
          <div className="h-80 overflow-hidden rounded-panel border border-line"><Sidebar label="Example sidebar" activeHref="#raid" groups={[{ title: 'Protection', items: [{ href: '#raid', label: 'Anti-raid', icon: <ShieldIcon /> }, { href: '#nuke', label: 'Anti-nuke', icon: <ShieldIcon /> }] }, { title: 'Utilities', items: [{ href: '#polls', label: 'Polls' }] }]} /></div>
        </Section>

        <Section id="overlays" title="Modal, drawer, toasts, command palette">
          <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setModal(true)}>Open modal</Button><Button variant="secondary" onClick={() => setDrawer(true)}>Open drawer</Button><Button variant="secondary" onClick={() => setPalette(true)}>Open command palette</Button></div>
          <div className="mt-5"><ToastButtons /></div>
        </Section>

        <Section id="states" title="Empty, loading, error, skeleton">
          <div className="grid gap-4 md:grid-cols-3">
            <EmptyState title="No timed messages yet" body="Add one to post on a schedule." action={<Button size="sm">Add timed message</Button>} />
            <LoadingState label="Loading settings" />
            <ErrorState title="Could not load logs" body="The API did not answer. Check that the bot is online, then try again." action={<Button size="sm" variant="secondary">Try again</Button>} />
          </div>
          <div className="mt-6 flex flex-col gap-2"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
        </Section>

        <Section id="motion" title="Motion and accessibility">
          <ul className="max-w-prose list-disc pl-5 text-muted marker:text-accent">
            <li>Motion only shows that something changed (a toggle, an opened panel). The one ambient moment is the sun rising on the home page horizon.</li>
            <li>With reduced motion on, all animation and transitions are effectively off.</li>
            <li>Every control has a visible focus ring, a label and a keyboard path. Dialogs trap focus and return it on close.</li>
          </ul>
        </Section>
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title="Restore this backup?" footer={<><Button variant="secondary" onClick={() => setModal(false)}>Cancel</Button><Button variant="danger" onClick={() => setModal(false)}>Restore backup</Button></>}>
        Roles, channels and permissions will be put back as they were in this backup. Members and messages are not touched.
      </Modal>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Request history" footer={<Button onClick={() => setDrawer(false)}>Done</Button>}>
        <p className="text-muted">Each change you make is a request the bot checks before applying.</p>
      </Drawer>
      <GlobalPaletteKey onOpen={() => setPalette(true)} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} placeholder="Search the dashboard" emptyLabel="Nothing matches." />
    </ToastProvider>
  );
}

function GlobalPaletteKey({ onOpen }: { onOpen: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); onOpen(); } };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [onOpen]);
  return null;
}
