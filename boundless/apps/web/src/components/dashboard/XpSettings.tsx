'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { LIMITS } from '@boundless/shared/limits';
import {
  XP_CURVES,
  XP_LIMITS,
  formulaOf,
  renderLevelUpMessage,
  totalXpForLevel,
  voiceRange,
  type XpConfig,
} from '@boundless/shared/xp';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { Badge, Button, Input, Select, Textarea, Toggle } from '@/components/ui/primitives';
import { cx } from '@/lib/cx';
import type { Dict } from '@/lib/i18n';
import { changedKeys, channelChoices, problems as findProblems, roleChoices, type Directory, type Node } from '@/lib/dashboard/form';
import { useSubmit } from './useSubmit';

/**
 * The Leveling page: one card per setting, grouped the way server owners look for them (XP options, level-up message, role rewards,
 * boosters, highlights, rank card, restrictions). It edits the same `xp` module config as the generic form; nothing here talks to
 * Discord, every change goes out as a ChangeRequest like the other dashboard pages.
 */

type Choice = { value: string; label: string };
interface Props {
  guildId: string;
  csrf: string;
  userId: string;
  t: Dict['dash'];
  enabled: boolean;
  /** Always complete (the server runs it through `normalizeXpConfig`), so every field below exists. */
  config: XpConfig;
  tree: Node | null;
  directory: Directory | null;
  locked: boolean;
  isOwner: boolean;
  /** The member-facing leaderboard, and the page that edits its vanity address. */
  leaderboardHref: string;
  leaderboardSettingsHref: string;
  note?: string;
}

const TEXT = {
  leveling: 'Leveling',
  options: 'XP options',
  optionsDesc: 'Customize how much XP is earned for participation in your server.',
  formula: 'Formula',
  formulaDesc: 'Change how much XP is needed for each level.',
  curve: 'Curve',
  multiplier: 'Multiplier',
  maxLevel: 'Max level',
  unlimited: 'Unlimited',
  message: 'Message XP',
  messageDesc: 'Members earn random XP per message, or XP per word.',
  mode: 'Mode',
  perWord: 'Per word',
  random: 'Random per message',
  min: 'Min',
  max: 'Max',
  xpPerWord: 'XP per word',
  cooldown: 'Cooldown (seconds)',
  minChars: 'Minimum characters',
  dupWindow: 'Repeat window (seconds)',
  voice: 'Voice XP',
  voiceDesc: 'Assign XP to members who are active in voice channels.',
  minMembers: 'Minimum members',
  antiAfk: 'Anti AFK (muted members earn nothing)',
  reaction: 'Reaction XP',
  reactionDesc: 'Assign XP to members for sending and receiving reactions.',
  awards: 'Awards',
  both: 'Both',
  giver: 'Sender',
  receiver: 'Receiver',
  calc: 'Level calculator',
  calcDesc: 'A rough estimate of how long a level takes with the current settings.',
  targetLevel: 'Target level',
  levelup: 'Level-up message',
  levelupDesc: 'Customize the message sent when a member levels up.',
  announce: 'Announce',
  inChannel: 'In a channel',
  inDm: 'In a direct message',
  announceOff: 'Do not announce',
  sameChannel: 'Where the member was chatting',
  tags: 'Tags',
  tagsDesc: '{user.mention}, {user.name}, {user.level}, {user.xp}, {server}, {earned:You earned the {name} or {mention} role!}',
  includeImage: 'Include level-up image',
  preview: 'Preview',
  roleRewards: 'Role rewards',
  roleRewardsDesc: 'Role rewards are given to members when they reach the level.',
  stackRewards: 'Stack rewards',
  stackRewardsOff: 'Off: only the highest reward role is kept.',
  clickRemove: 'Click to remove',
  level: 'Level',
  role: 'Role',
  channel: 'Channel',
  addReward: 'Add reward',
  firstPlace: 'First place role',
  firstPlaceDesc: 'The role goes to the member with the most XP. Updates once per day.',
  boosters: 'XP boosters',
  boostersDesc: 'Manage XP boosters for your server, enhancing member rewards and engagement.',
  stackBoosters: 'Stack boosters',
  stackBoostersDesc: 'Stack boosters, or if disabled only apply the highest boost.',
  vote: 'Vote reward',
  voteDesc: 'Reward members for voting for Boundless.',
  voteNote: 'Not available yet: Boundless has no vote listing connected.',
  effort: 'Effort booster',
  effortDesc: 'Long messages, or messages with pictures, earn a bonus.',
  words: 'Words',
  images: 'Images',
  boostPercent: 'Boost percentage',
  roleBoosters: 'Role boosters',
  roleBoostersDesc: 'Members with a booster role earn more XP.',
  channelBoosters: 'Channel boosters',
  channelBoostersDesc: 'Members who take part in a booster channel earn more XP.',
  percentage: 'Percentage',
  addBooster: 'Add booster',
  highlights: 'Weekly & monthly highlights',
  highlightsDesc: 'Post a recap of the most active members. Boundless posts the weekly recap on Sunday at 12am UTC and the monthly one on the 1st.',
  weekly: 'Weekly highlights',
  weeklyDesc: 'Post the top 10 most active members of the past week to the channel of your choice.',
  monthly: 'Monthly highlights',
  monthlyDesc: 'Post the top 10 most active members of the past month to the channel of your choice.',
  rankCard: 'Rank card',
  rankCardTitle: 'Customize the default server card',
  rankCardDesc: 'Colours used by /rank. Leave a colour on default to keep Boundless\u2019s own look.',
  accent: 'Accent colour',
  background: 'Background colour',
  useDefault: 'Default',
  management: 'XP management',
  ownerOnly: 'Owner only',
  managementDesc: 'These settings can only be managed by the server owner. /xp and resetting XP also need the Manage Server permission.',
  disableXp: 'Disable /xp command',
  disableXpDesc: 'Lock /xp to the server owner.',
  disableReset: 'Disable leaderboard reset',
  disableResetDesc: 'Lock resetting XP to the server owner.',
  leaderboard: 'Leaderboard',
  vanity: 'Leaderboard vanity',
  vanityDesc: 'The public address of your leaderboard (for example boundless.site/leaderboard/your-server).',
  manageVanity: 'Manage vanity URL',
  viewLeaderboard: 'View leaderboard',
  autoReset: 'Auto reset',
  autoResetDesc: 'Reset a member\u2019s level and XP when they leave the server. Statistics are not reset.',
  restrictions: 'XP restrictions',
  restrictionsDesc: 'Set up who and where your members can earn XP in your server.',
  noXpChannels: 'No XP channels',
  noXpChannelsBlock: 'Members will not earn XP in the channels selected.',
  noXpChannelsAllow: 'Members will earn XP only in the channels selected.',
  toggleMode: 'Toggle mode',
  noXpRoles: 'No XP roles',
  noXpRolesDesc: 'Any member with one of these roles will not gain XP when they message.',
  threadXp: 'Thread XP',
  threadXpDesc: 'Should members earn XP in public and private threads?',
  forumXp: 'Forum XP',
  forumXpDesc: 'Should members earn XP in forum channel threads?',
  voiceTextXp: 'Text in voice XP',
  voiceTextXpDesc: 'Should members earn XP in text voice channels?',
  slashXp: 'Slash command XP',
  slashXpDesc: 'Should members earn XP when running slash commands (any bot)?',
  required: 'Required',
  add: 'Add',
} as const;

const hex = (n: number | null): string => `#${(n ?? 0).toString(16).padStart(6, '0')}`;
const percentOf = (m: number): number => Math.round((m - 1) * 100);
const SNOWFLAKE = /^\d{17,20}$/;

/* ---------------------------------------------------------------- layout pieces */

export function Group({ title, desc, badge, children }: { title: string; desc?: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-label={title}>
      <div>
        <h2 className="flex flex-wrap items-center gap-2 text-step-2 font-bold">{title}{badge}</h2>
        {desc ? <p className="max-w-prose text-muted">{desc}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function Card({ title, desc, right, children, className }: { title: string; desc?: string; right?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col gap-4 rounded-panel border border-line bg-surface p-5', className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-step-1 font-semibold">{title}</h3>
          {desc ? <p className="text-step--1 text-muted">{desc}</p> : null}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export const Row = ({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 }) => (
  <div className={cx('grid gap-3', cols === 2 ? 'sm:grid-cols-2' : cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4')}>{children}</div>
);

/* ---------------------------------------------------------------- inputs */

interface NumProps { label: string; value: number | null; onChange: (v: number | null) => void; min: number; max: number; int?: boolean; step?: number; nullable?: boolean; placeholder?: string; disabled?: boolean; hint?: string }

/** A number box that lets the person clear it and retype. Out-of-range values are passed on, so the form's own check flags them and blocks Save. */
export function NumField({ label, value, onChange, min, max, int = true, step, nullable, placeholder, disabled, hint }: NumProps) {
  const shown = value === null ? '' : String(value);
  const [text, setText] = useState(shown);
  useEffect(() => {
    setText((cur) => (cur.trim() === '' ? (value === null ? cur : shown) : Number(cur) === value ? cur : shown));
  }, [value, shown]);
  const n = Number(text);
  const empty = text.trim() === '';
  const bad = empty ? !nullable : !Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n));
  return (
    <Input label={label} type="number" inputMode={int ? 'numeric' : 'decimal'} value={text} min={min} max={max} step={step ?? (int ? 1 : 'any')} placeholder={placeholder} disabled={disabled}
      hint={hint} error={bad ? (empty ? TEXT.required : `${min} – ${max}`) : undefined}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (v.trim() === '') { if (nullable) onChange(null); return; }
        const parsed = Number(v);
        if (Number.isFinite(parsed)) onChange(parsed);
      }} />
  );
}

/** One channel or role. Without the server's names it falls back to typing the id, like the generic form. */
export function IdSelect({ label, value, onChange, choices, none, disabled, t }: { label: string; value: string | null; onChange: (v: string | null) => void; choices: Choice[] | null; none: string; disabled?: boolean; t: Dict['dash'] }) {
  if (!choices) {
    return <Input label={label} value={value ?? ''} inputMode="numeric" disabled={disabled} error={value && !SNOWFLAKE.test(value) ? t.problems.required : undefined}
      onChange={(e) => onChange(e.target.value.trim() === '' ? null : e.target.value.trim())} />;
  }
  const options: Choice[] = [{ value: '', label: none }, ...choices];
  if (value && !choices.some((c) => c.value === value)) options.push({ value, label: `${t.unknownItem} (${value})` });
  return <Select label={label} value={value ?? ''} options={options} disabled={disabled} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)} />;
}

/** Many channels or roles as removable chips, with a menu to add another. */
export function ChipPicker({ label, value, onChange, choices, max, disabled, t }: { label: string; value: string[]; onChange: (v: string[]) => void; choices: Choice[] | null; max: number; disabled?: boolean; t: Dict['dash'] }) {
  const names = new Map((choices ?? []).map((c) => [c.value, c.label]));
  const [typed, setTyped] = useState('');
  const full = value.length >= max;
  return (
    <div className="flex flex-col gap-2">
      {choices ? (
        <Select label={label} value="" disabled={disabled || full} options={[{ value: '', label: t.addItem }, ...choices.filter((c) => !value.includes(c.value))]} onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }} />
      ) : (
        <div className="flex items-end gap-2">
          <div className="flex-1"><Input label={label} value={typed} inputMode="numeric" disabled={disabled || full} onChange={(e) => setTyped(e.target.value.trim())} /></div>
          <Button variant="secondary" disabled={disabled || full || !SNOWFLAKE.test(typed) || value.includes(typed)} onClick={() => { onChange([...value, typed]); setTyped(''); }}>{TEXT.add}</Button>
        </div>
      )}
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((id) => (
            <li key={id} className="flex items-center gap-1 rounded-full border border-edge bg-raised py-1 pl-3 pr-1 text-step--1">
              {names.get(id) ?? id}
              <button type="button" disabled={disabled} aria-label={`${t.remove}: ${names.get(id) ?? id}`} onClick={() => onChange(value.filter((x) => x !== id))} className="h-6 w-6 rounded-full text-muted hover:bg-surface hover:text-ink">×</button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export const ToggleCard = ({ title, desc, checked, onChange, disabled, children, badge }: { title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children?: ReactNode; badge?: ReactNode }) => (
  <Card title={title} desc={desc} right={<Toggle checked={checked} onChange={onChange} label={title} hideLabel disabled={disabled} />}>
    {badge}
    {children}
  </Card>
);

/* ---------------------------------------------------------------- the page */

export function XpSettings(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<XpConfig>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as XpConfig); }, [saved]);

  const patch = changedKeys(p.config as unknown as Record<string, unknown>, draft as unknown as Record<string, unknown>);
  const found = p.tree ? findProblems(p.tree, draft) : {};
  const errors = Object.fromEntries(Object.entries(found).filter(([path]) => (path.split('.')[0] ?? '') in patch));
  const dirty = Object.keys(patch).length > 0 || enabled !== p.enabled;
  const blocked = Object.keys(errors).length > 0 || p.locked;
  const off = p.locked || busy;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled) ok = (await submit('xp', { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit('xp', { kind: 'module.config', patch })) === 'applied';
    if (ok) router.refresh();
  }
  const discard = () => { setDraft(p.config); setEnabled(p.enabled); };

  const set = <K extends keyof XpConfig>(key: K, value: XpConfig[K]): void => setDraft((d) => ({ ...d, [key]: value }));
  /** Changes some fields of a nested settings object and keeps the rest. */
  const merge = <K extends 'message' | 'formula' | 'voice' | 'reaction' | 'boosters' | 'restrictions' | 'levelUp' | 'highlights' | 'rankCard' | 'management'>(key: K, part: Partial<XpConfig[K]>): void =>
    setDraft((d) => ({ ...d, [key]: { ...(d[key] as object), ...(part as object) } }) as XpConfig);

  const setHighlight = (k: 'weekly' | 'monthly', part: Partial<XpConfig['highlights']['weekly']>): void =>
    setDraft((d) => ({ ...d, highlights: { ...d.highlights, [k]: { ...d.highlights[k], ...part } } }));
  const setCardColor = (k: 'accent' | 'background', value: number | null): void =>
    setDraft((d) => ({ ...d, rankCard: { ...d.rankCard, [k]: value } }));

  const dir = p.directory;
  const textChannels = dir ? channelChoices(dir, 'text') : null;
  const anyChannels = dir ? [...channelChoices(dir, 'any'), ...channelChoices(dir, 'category')] : null;
  const roles = dir ? roleChoices(dir) : null;
  const roleName = (id: string): string => roles?.find((r) => r.value === id)?.label ?? id;
  const channelName = (id: string): string => anyChannels?.find((c) => c.value === id)?.label ?? id;

  const c = draft;
  const formula = formulaOf(c);
  const range = voiceRange(c.voice);
  const perWord = c.message.mode === 'perWord';

  return (
    <div className="flex flex-col gap-10">
      <section aria-label={t.moduleOn}>
        <FeatureRow label={TEXT.leveling} description={p.locked ? t.lockedBody : undefined} status={enabled ? { kind: 'enabled' } : { kind: 'disabled' }} locked={p.locked}
          labels={{ enabled: t.on, disabled: t.off, usage: '{used} / {max}', locked: t.locked }}
          control={<Toggle checked={enabled} onChange={setEnabled} label={t.moduleOn} hideLabel disabled={p.locked || busy} />} />
      </section>
      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}
      {p.directory ? null : <p className="text-step--1 text-warn">{t.noDirectory}</p>}

      {/* ---------------------------------------------------------- XP options */}
      <Group title={TEXT.options} desc={TEXT.optionsDesc} badge={<Badge tone="accent">New features</Badge>}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={TEXT.formula} desc={TEXT.formulaDesc}>
            <Row>
              <Select label={TEXT.curve} value={c.formula.curve} disabled={off} options={XP_CURVES.map((k) => ({ value: k, label: k.charAt(0).toUpperCase() + k.slice(1) }))} onChange={(e) => merge('formula', { curve: e.target.value as XpConfig['formula']['curve'] })} />
              <NumField label={TEXT.multiplier} value={c.formula.multiplier} min={0.1} max={10} int={false} disabled={off} onChange={(v) => merge('formula', { multiplier: v ?? 1 })} />
              <NumField label={TEXT.maxLevel} value={c.formula.maxLevel} min={1} max={XP_LIMITS.maxLevel} nullable placeholder={TEXT.unlimited} disabled={off} onChange={(v) => merge('formula', { maxLevel: v })} />
            </Row>
          </Card>

          <ToggleCard title={TEXT.message} desc={TEXT.messageDesc} checked={c.message.enabled} onChange={(v) => merge('message', { enabled: v })} disabled={off}>
            <Row cols={4}>
              <Select label={TEXT.mode} value={c.message.mode} disabled={off} options={[{ value: 'perWord', label: TEXT.perWord }, { value: 'random', label: TEXT.random }]} onChange={(e) => merge('message', { mode: e.target.value as XpConfig['message']['mode'] })} />
              <NumField label={TEXT.min} value={perWord ? 1 : c.message.min} min={0} max={100} disabled={off || perWord} onChange={(v) => merge('message', { min: v ?? 0 })} />
              <NumField label={perWord ? TEXT.xpPerWord : TEXT.max} value={c.message.max} min={0} max={100} disabled={off} onChange={(v) => merge('message', { max: v ?? 0 })} />
              <NumField label={TEXT.cooldown} value={c.message.cooldownSec} min={5} max={3600} disabled={off} onChange={(v) => merge('message', { cooldownSec: v ?? 60 })} />
            </Row>
            <Row cols={2}>
              <NumField label={TEXT.minChars} value={c.message.minChars} min={0} max={100} disabled={off} onChange={(v) => merge('message', { minChars: v ?? 0 })} />
              <NumField label={TEXT.dupWindow} value={c.message.duplicateWindowSec} min={0} max={3600} disabled={off} onChange={(v) => merge('message', { duplicateWindowSec: v ?? 0 })} />
            </Row>
          </ToggleCard>

          <ToggleCard title={TEXT.voice} desc={TEXT.voiceDesc} checked={c.voice.enabled} onChange={(v) => merge('voice', { enabled: v })} disabled={off}>
            <Row>
              <NumField label={TEXT.min} value={range.min} min={0} max={100} disabled={off} onChange={(v) => merge('voice', { min: v ?? 0, max: c.voice.max ?? range.max })} />
              <NumField label={TEXT.max} value={range.max} min={0} max={100} disabled={off} onChange={(v) => merge('voice', { max: v ?? 0, min: c.voice.min ?? range.min })} />
              <NumField label={TEXT.cooldown} value={c.voice.cooldownSec} min={60} max={3600} disabled={off} onChange={(v) => merge('voice', { cooldownSec: v ?? 60 })} />
            </Row>
            <Row cols={2}>
              <NumField label={TEXT.minMembers} value={c.voice.minPeople} min={1} max={20} disabled={off} onChange={(v) => merge('voice', { minPeople: v ?? 1 })} />
              <div className="flex items-end pb-1"><Toggle label={TEXT.antiAfk} checked={c.voice.requireUnmuted} disabled={off} onChange={(v) => merge('voice', { requireUnmuted: v })} /></div>
            </Row>
          </ToggleCard>

          <ToggleCard title={TEXT.reaction} desc={TEXT.reactionDesc} checked={c.reaction.enabled} onChange={(v) => merge('reaction', { enabled: v })} disabled={off} badge={<span><Badge tone="accent">New</Badge></span>}>
            <Row cols={4}>
              <Select label={TEXT.awards} value={c.reaction.awards} disabled={off} options={[{ value: 'both', label: TEXT.both }, { value: 'giver', label: TEXT.giver }, { value: 'receiver', label: TEXT.receiver }]} onChange={(e) => merge('reaction', { awards: e.target.value as XpConfig['reaction']['awards'] })} />
              <NumField label={TEXT.min} value={c.reaction.min} min={0} max={100} disabled={off} onChange={(v) => merge('reaction', { min: v ?? 0 })} />
              <NumField label={TEXT.max} value={c.reaction.max} min={0} max={100} disabled={off} onChange={(v) => merge('reaction', { max: v ?? 0 })} />
              <NumField label={TEXT.cooldown} value={c.reaction.cooldownSec} min={5} max={3600} disabled={off} onChange={(v) => merge('reaction', { cooldownSec: v ?? 300 })} />
            </Row>
          </ToggleCard>
        </div>
        <LevelCalculator formula={formula} cfg={c} />
      </Group>

      {/* ---------------------------------------------------------- level-up message */}
      <Group title={TEXT.levelup} desc={TEXT.levelupDesc}>
        <Card title={TEXT.levelup}>
          <p className="text-step--1 text-muted"><strong className="text-ink">{TEXT.tags}:</strong> <code className="font-mono">{TEXT.tagsDesc}</code></p>
          <Row cols={2}>
            <Select label={TEXT.announce} value={c.levelUp.mode} disabled={off} options={[{ value: 'channel', label: TEXT.inChannel }, { value: 'dm', label: TEXT.inDm }, { value: 'off', label: TEXT.announceOff }]} onChange={(e) => merge('levelUp', { mode: e.target.value as XpConfig['levelUp']['mode'] })} />
            {c.levelUp.mode === 'channel' ? <IdSelect label={TEXT.channel} value={c.levelUp.channelId} onChange={(v) => merge('levelUp', { channelId: v })} choices={textChannels} none={TEXT.sameChannel} disabled={off} t={t} /> : <div />}
          </Row>
          <Textarea label={TEXT.levelup} rows={3} maxLength={XP_LIMITS.levelUpTemplateMax} value={c.levelUp.message} disabled={off} hint={`${c.levelUp.message.length} / ${XP_LIMITS.levelUpTemplateMax}`} onChange={(e) => merge('levelUp', { message: e.target.value })} />
          <Toggle label={TEXT.includeImage} checked={c.levelUp.card} disabled={off} onChange={(v) => merge('levelUp', { card: v })} />
          <LevelUpPreview cfg={c} firstRole={c.levelRoles[0] ? roleName(c.levelRoles[0].roleId) : null} />
        </Card>
      </Group>

      {/* ---------------------------------------------------------- role rewards */}
      <Group title={TEXT.roleRewards} desc={TEXT.roleRewardsDesc}>
        <Card title={TEXT.roleRewards} desc={TEXT.roleRewardsDesc} right={<span className="font-semibold">{c.levelRoles.length}/{LIMITS.levelRoles} used</span>}>
          <Toggle label={TEXT.stackRewards} checked={c.levelRoleMode === 'stack'} disabled={off} onChange={(v) => set('levelRoleMode', v ? 'stack' : 'replace')} />
          {c.levelRoleMode === 'replace' ? <p className="text-step--1 text-muted">{TEXT.stackRewardsOff}</p> : null}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <p className="text-step--1 font-semibold">{TEXT.roleRewards} ({TEXT.clickRemove})</p>
              <ul className="flex flex-col gap-1">
                {[...c.levelRoles].sort((a, b) => a.level - b.level).map((r) => (
                  <li key={`${r.level}:${r.roleId}`}>
                    <button type="button" disabled={off} onClick={() => set('levelRoles', c.levelRoles.filter((x) => x !== r))} className="text-left font-semibold hover:text-danger disabled:cursor-not-allowed">{r.level}. {roleName(r.roleId)} <span className="font-normal text-muted">{`{Lv${r.level}}`}</span></button>
                  </li>
                ))}
              </ul>
            </div>
            <AddRow<{ level: number | null; roleId: string | null }>
              initial={{ level: 1, roleId: null }} addLabel={TEXT.addReward} disabled={off || c.levelRoles.length >= LIMITS.levelRoles}
              canAdd={(f) => f.level !== null && f.level >= 1 && f.level <= XP_LIMITS.maxLevel && f.roleId !== null && SNOWFLAKE.test(f.roleId)}
              onAdd={(f) => set('levelRoles', [...c.levelRoles.filter((x) => x.level !== f.level), { level: f.level as number, roleId: f.roleId as string }].sort((a, b) => a.level - b.level))}>
              {(f, setF) => (
                <Row cols={2}>
                  <NumField label={TEXT.level} value={f.level} min={1} max={XP_LIMITS.maxLevel} disabled={off} onChange={(v) => setF({ ...f, level: v })} />
                  <IdSelect label={TEXT.role} value={f.roleId} onChange={(v) => setF({ ...f, roleId: v })} choices={roles} none={t.choose} disabled={off} t={t} />
                </Row>
              )}
            </AddRow>
          </div>
        </Card>
        <Card title={TEXT.firstPlace} desc={TEXT.firstPlaceDesc} right={<Badge tone="accent">New</Badge>} className="max-w-xl">
          <IdSelect label={TEXT.role} value={c.firstPlaceRoleId} onChange={(v) => set('firstPlaceRoleId', v)} choices={roles} none={t.none} disabled={off} t={t} />
        </Card>
      </Group>

      {/* ---------------------------------------------------------- boosters */}
      <Group title={TEXT.boosters} desc={TEXT.boostersDesc}>
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr_2fr]">
          <ToggleCard title={TEXT.stackBoosters} desc={TEXT.stackBoostersDesc} checked={c.boosters.stack} onChange={(v) => merge('boosters', { stack: v })} disabled={off} />
          <Card title={TEXT.vote} desc={TEXT.voteDesc} right={<Toggle checked={false} onChange={() => undefined} label={TEXT.vote} hideLabel disabled />}>
            <p className="text-step--1 text-muted">{TEXT.voteNote}</p>
          </Card>
          <ToggleCard title={TEXT.effort} desc={TEXT.effortDesc} checked={c.boosters.effort.enabled} onChange={(v) => merge('boosters', { effort: { ...c.boosters.effort, enabled: v } })} disabled={off}>
            <Row>
              <NumField label={TEXT.words} value={c.boosters.effort.words} min={1} max={500} disabled={off || !c.boosters.effort.enabled} onChange={(v) => merge('boosters', { effort: { ...c.boosters.effort, words: v ?? 25 } })} />
              <NumField label={TEXT.images} value={c.boosters.effort.images} min={1} max={10} disabled={off || !c.boosters.effort.enabled} onChange={(v) => merge('boosters', { effort: { ...c.boosters.effort, images: v ?? 3 } })} />
              <NumField label={TEXT.boostPercent} value={c.boosters.effort.percent} min={1} max={400} disabled={off || !c.boosters.effort.enabled} onChange={(v) => merge('boosters', { effort: { ...c.boosters.effort, percent: v ?? 10 } })} />
            </Row>
          </ToggleCard>
        </div>

        <Card title={TEXT.roleBoosters} desc={TEXT.roleBoostersDesc} right={<span className="text-step--1 text-muted">{c.multipliers.roles.length}/{XP_LIMITS.multiplierRoles}</span>}>
          <div className="grid gap-6 md:grid-cols-2">
            <BoosterList title={`${TEXT.roleBoosters} (${TEXT.clickRemove})`} disabled={off}
              items={c.multipliers.roles.map((r) => ({ id: r.roleId, name: roleName(r.roleId), percent: percentOf(r.multiplier) }))}
              onRemove={(id) => setDraft((d) => ({ ...d, multipliers: { ...d.multipliers, roles: d.multipliers.roles.filter((r) => r.roleId !== id) } }))} />
            <AddRow<{ percent: number | null; id: string | null }> initial={{ percent: 10, id: null }} addLabel={TEXT.addBooster} disabled={off || c.multipliers.roles.length >= XP_LIMITS.multiplierRoles}
              canAdd={(f) => f.percent !== null && f.percent >= -100 && f.percent <= 400 && f.id !== null && SNOWFLAKE.test(f.id)}
              onAdd={(f) => setDraft((d) => ({ ...d, multipliers: { ...d.multipliers, roles: [...d.multipliers.roles.filter((r) => r.roleId !== f.id), { roleId: f.id as string, multiplier: 1 + (f.percent as number) / 100 }] } }))}>
              {(f, setF) => (
                <Row cols={2}>
                  <NumField label={TEXT.percentage} value={f.percent} min={-100} max={400} disabled={off} onChange={(v) => setF({ ...f, percent: v })} />
                  <IdSelect label={TEXT.role} value={f.id} onChange={(v) => setF({ ...f, id: v })} choices={roles} none={t.choose} disabled={off} t={t} />
                </Row>
              )}
            </AddRow>
          </div>
        </Card>

        <Card title={TEXT.channelBoosters} desc={TEXT.channelBoostersDesc} right={<span className="text-step--1 text-muted">{c.multipliers.channels.length}/{XP_LIMITS.multiplierChannels}</span>}>
          <div className="grid gap-6 md:grid-cols-2">
            <BoosterList title={`${TEXT.channelBoosters} (${TEXT.clickRemove})`} disabled={off}
              items={c.multipliers.channels.map((r) => ({ id: r.channelId, name: channelName(r.channelId), percent: percentOf(r.multiplier) }))}
              onRemove={(id) => setDraft((d) => ({ ...d, multipliers: { ...d.multipliers, channels: d.multipliers.channels.filter((r) => r.channelId !== id) } }))} />
            <AddRow<{ percent: number | null; id: string | null }> initial={{ percent: 10, id: null }} addLabel={TEXT.addBooster} disabled={off || c.multipliers.channels.length >= XP_LIMITS.multiplierChannels}
              canAdd={(f) => f.percent !== null && f.percent >= -100 && f.percent <= 400 && f.id !== null && SNOWFLAKE.test(f.id)}
              onAdd={(f) => setDraft((d) => ({ ...d, multipliers: { ...d.multipliers, channels: [...d.multipliers.channels.filter((r) => r.channelId !== f.id), { channelId: f.id as string, multiplier: 1 + (f.percent as number) / 100 }] } }))}>
              {(f, setF) => (
                <Row cols={2}>
                  <NumField label={TEXT.percentage} value={f.percent} min={-100} max={400} disabled={off} onChange={(v) => setF({ ...f, percent: v })} />
                  <IdSelect label={TEXT.channel} value={f.id} onChange={(v) => setF({ ...f, id: v })} choices={anyChannels} none={t.choose} disabled={off} t={t} />
                </Row>
              )}
            </AddRow>
          </div>
        </Card>
      </Group>

      {/* ---------------------------------------------------------- highlights */}
      <Group title={TEXT.highlights} desc={TEXT.highlightsDesc} badge={<Badge tone="warn">Beta</Badge>}>
        <div className="grid gap-4 lg:grid-cols-2">
          {(['weekly', 'monthly'] as const).map((k) => (
            <ToggleCard key={k} title={k === 'weekly' ? TEXT.weekly : TEXT.monthly} desc={k === 'weekly' ? TEXT.weeklyDesc : TEXT.monthlyDesc} checked={c.highlights[k].enabled} disabled={off}
              onChange={(v) => setHighlight(k, { enabled: v })}>
              <IdSelect label={TEXT.channel} value={c.highlights[k].channelId} onChange={(v) => setHighlight(k, { channelId: v })} choices={textChannels} none={t.choose} disabled={off} t={t} />
              {c.highlights[k].enabled && !c.highlights[k].channelId ? <p className="text-step--1 text-warn">Pick a channel, or nothing will be posted.</p> : null}
            </ToggleCard>
          ))}
        </div>
      </Group>

      {/* ---------------------------------------------------------- rank card */}
      <Group title={TEXT.rankCard}>
        <Card title={TEXT.rankCardTitle} desc={TEXT.rankCardDesc}>
          <div className="grid items-end gap-6 md:grid-cols-[1fr_1fr_1.4fr]">
            {(['accent', 'background'] as const).map((k) => (
              <div key={k} className="flex items-end gap-2">
                <div className="flex-1"><Input label={k === 'accent' ? TEXT.accent : TEXT.background} type="color" value={hex(c.rankCard[k] ?? (k === 'accent' ? 0x5aa5ff : 0x181a26))} disabled={off} hint={c.rankCard[k] === null ? TEXT.useDefault : hex(c.rankCard[k])} onChange={(e) => setCardColor(k, parseInt(e.target.value.slice(1), 16))} /></div>
                {c.rankCard[k] !== null ? <Button variant="secondary" disabled={off} onClick={() => setCardColor(k, null)}>{TEXT.useDefault}</Button> : null}
              </div>
            ))}
            <RankPreview accent={c.rankCard.accent} background={c.rankCard.background} />
          </div>
        </Card>
      </Group>

      {/* ---------------------------------------------------------- xp management */}
      <Group title={TEXT.management} desc={TEXT.managementDesc} badge={<Badge tone="info">{TEXT.ownerOnly}</Badge>}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <ToggleCard title={TEXT.disableXp} desc={TEXT.disableXpDesc} checked={c.management.lockXpCommand} onChange={(v) => merge('management', { lockXpCommand: v })} disabled={off || !p.isOwner} />
          <ToggleCard title={TEXT.disableReset} desc={TEXT.disableResetDesc} checked={c.management.lockLeaderboardReset} onChange={(v) => merge('management', { lockLeaderboardReset: v })} disabled={off || !p.isOwner} />
        </div>
        {p.isOwner ? null : <p className="text-step--1 text-muted">Only the server owner can change these two switches.</p>}
      </Group>

      {/* ---------------------------------------------------------- leaderboard */}
      <Group title={TEXT.leaderboard}>
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card title={TEXT.vanity} desc={TEXT.vanityDesc}>
            <div><a className="inline-flex h-11 items-center rounded-control border border-edge bg-surface px-4 font-semibold hover:bg-raised" href={p.leaderboardSettingsHref}>{TEXT.manageVanity}</a></div>
          </Card>
          <Card title={TEXT.viewLeaderboard}>
            <div><a className="inline-flex h-11 items-center rounded-control bg-accent px-4 font-semibold text-on-accent hover:bg-accent/90" href={p.leaderboardHref}>{TEXT.viewLeaderboard}</a></div>
          </Card>
        </div>
        <ToggleCard title={TEXT.autoReset} desc={TEXT.autoResetDesc} checked={c.autoReset} onChange={(v) => set('autoReset', v)} disabled={off} />
      </Group>

      {/* ---------------------------------------------------------- restrictions */}
      <Group title={TEXT.restrictions} desc={TEXT.restrictionsDesc}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={TEXT.noXpChannels} desc={c.ignoredChannelsMode === 'allow' ? TEXT.noXpChannelsAllow : TEXT.noXpChannelsBlock}
            right={<Button variant="primary" size="sm" disabled={off} onClick={() => set('ignoredChannelsMode', c.ignoredChannelsMode === 'allow' ? 'block' : 'allow')}>{TEXT.toggleMode}</Button>}>
            <ChipPicker label={TEXT.noXpChannels} value={c.ignoredChannels} onChange={(v) => set('ignoredChannels', v)} choices={anyChannels} max={XP_LIMITS.ignoredChannels} disabled={off} t={t} />
          </Card>
          <Card title={TEXT.noXpRoles} desc={TEXT.noXpRolesDesc}>
            <ChipPicker label={TEXT.noXpRoles} value={c.ignoredRoles} onChange={(v) => set('ignoredRoles', v)} choices={roles} max={XP_LIMITS.ignoredRoles} disabled={off} t={t} />
          </Card>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <ToggleCard title={TEXT.threadXp} desc={TEXT.threadXpDesc} checked={c.restrictions.threads} onChange={(v) => merge('restrictions', { threads: v })} disabled={off} />
          <ToggleCard title={TEXT.forumXp} desc={TEXT.forumXpDesc} checked={c.restrictions.forum} onChange={(v) => merge('restrictions', { forum: v })} disabled={off} />
          <ToggleCard title={TEXT.voiceTextXp} desc={TEXT.voiceTextXpDesc} checked={c.restrictions.textInVoice} onChange={(v) => merge('restrictions', { textInVoice: v })} disabled={off} />
          <ToggleCard title={TEXT.slashXp} desc={TEXT.slashXpDesc} checked={c.restrictions.slashCommands} onChange={(v) => merge('restrictions', { slashCommands: v })} disabled={off} />
        </div>
      </Group>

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

/* ---------------------------------------------------------------- small widgets */

/** A little "add one" form with its own state, so typing in it never marks the page as changed. */
function AddRow<F>({ initial, addLabel, disabled, canAdd, onAdd, children }: { initial: F; addLabel: string; disabled?: boolean; canAdd: (f: F) => boolean; onAdd: (f: F) => void; children: (f: F, set: (next: F) => void) => ReactNode }) {
  const [f, setF] = useState<F>(initial);
  return (
    <div className="flex flex-col gap-3">
      {children(f, setF)}
      <div><Button variant="secondary" disabled={disabled || !canAdd(f)} onClick={() => { onAdd(f); setF(initial); }}>{addLabel}</Button></div>
    </div>
  );
}

function BoosterList({ title, items, onRemove, disabled }: { title: string; items: Array<{ id: string; name: string; percent: number }>; onRemove: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-step--1 font-semibold">{title}</p>
      {items.length === 0 ? <p className="text-step--1 text-muted">—</p> : (
        <ul className="flex flex-wrap gap-2">
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" disabled={disabled} onClick={() => onRemove(i.id)} className="rounded-full border border-edge bg-raised px-3 py-1 text-step--1 hover:border-danger hover:text-danger disabled:cursor-not-allowed">
                {i.name} <span className={i.percent < 0 ? 'text-danger' : 'text-ok'}>{i.percent > 0 ? '+' : ''}{i.percent}%</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What the announcement will look like, with made-up values. */
function LevelUpPreview({ cfg, firstRole }: { cfg: XpConfig; firstRole: string | null }) {
  const earned = firstRole ? [{ name: firstRole.replace(/^@/, ''), mention: firstRole }] : [{ name: 'Role', mention: '@Role' }];
  const text = renderLevelUpMessage(cfg.levelUp.message, { user: '@Member', name: 'Member', level: 5, xp: 1200, server: 'Your server', earned });
  return (
    <div className="rounded-control border border-line bg-bg p-4" aria-label={TEXT.preview}>
      <p className="mb-2 text-step--1 text-muted">{TEXT.preview}</p>
      <p className="whitespace-pre-wrap break-words">{text || '—'}</p>
      {cfg.levelUp.card ? <div aria-hidden className="mt-3 flex h-20 w-56 items-center gap-3 rounded-control border border-line bg-surface px-3 text-step--1 text-muted"><span className="h-10 w-10 rounded-full bg-accent/40" />Level-up! 4 → 5</div> : null}
    </div>
  );
}

function RankPreview({ accent, background }: { accent: number | null; background: number | null }) {
  const a = accent === null ? '#5aa5ff' : hex(accent);
  const b = background === null ? '#181a26' : hex(background);
  return (
    <div aria-hidden className="rounded-control border border-line p-3" style={{ background: b }}>
      <div className="flex items-center gap-3">
        <span className="h-12 w-12 shrink-0 rounded-full" style={{ background: a }} />
        <div className="min-w-0 flex-1">
          <p className="text-step--1 font-semibold" style={{ color: '#ecedf8' }}>MEMBER <span style={{ color: a }}>LEVEL 5</span></p>
          <div className="mt-2 h-3 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }}><div className="h-3 w-2/3 rounded-full" style={{ background: a }} /></div>
        </div>
      </div>
    </div>
  );
}

/** XP and rough time to reach a level, from the settings on this page (unsaved edits included). */
function LevelCalculator({ formula, cfg }: { formula: ReturnType<typeof formulaOf>; cfg: XpConfig }) {
  const [target, setTarget] = useState<number | null>(10);
  const top = Math.min(XP_LIMITS.maxLevel, formula.maxLevel ?? XP_LIMITS.maxLevel);
  const ok = target !== null && target >= 1 && target <= top;
  const total = ok ? totalXpForLevel(target, formula) : 0;
  const perMessage = cfg.message.mode === 'perWord' ? cfg.message.max * 10 : (cfg.message.min + cfg.message.max) / 2;
  const messages = ok && perMessage > 0 ? Math.ceil(total / perMessage) : null;
  const minutes = messages === null ? null : Math.ceil((messages * cfg.message.cooldownSec) / 60);
  const span = minutes === null ? '—' : minutes >= 2880 ? `${Math.round(minutes / 1440)} days` : minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`;
  return (
    <Card title={TEXT.calc} desc={TEXT.calcDesc}>
      <div className="grid items-end gap-4 sm:grid-cols-3">
        <NumField label={TEXT.targetLevel} value={target} min={1} max={top} onChange={setTarget} />
        <div><p className="text-step--1 text-muted">XP needed</p><p className="text-step-1 font-semibold">{ok ? total.toLocaleString('en-US') : '—'}</p></div>
        <div><p className="text-step--1 text-muted">Chatting non-stop, about</p><p className="text-step-1 font-semibold">{span}{messages !== null ? <span className="text-step--1 font-normal text-muted"> ({messages.toLocaleString('en-US')} messages)</span> : null}</p></div>
      </div>
    </Card>
  );
}
