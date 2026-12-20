'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  DEFAULT_GIVEAWAY_OPTIONS,
  GIVEAWAY_LIMITS,
  GiveawayCreateSchema,
  MESSAGE_COUNTER_LIMITS,
  NO_REQUIREMENTS,
  normalizeOptions,
  normalizeRequirements,
  type GiveawayOptions,
  type GiveawayRequirements,
  type GiveawaysConfig,
} from '@boundless/shared/giveaways';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { Button, Input, Select, Textarea, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { changedKeys, channelChoices, roleChoices, type Directory } from '@/lib/dashboard/form';
import { Card, ChipPicker, Group, IdSelect, NumField, Row } from './XpSettings';
import { useSubmit } from './useSubmit';

/**
 * The Giveaways page: server settings (who may run giveaways, captcha, public listing, DMs, the message counter, templates) and the
 * "Create giveaway" form with every option. Settings save through the usual module.config request; a new giveaway goes out as a
 * giveaway.create request and the bot posts it within seconds.
 */

interface Props {
  guildId: string;
  csrf: string;
  t: Dict['dash'];
  enabled: boolean;
  config: GiveawaysConfig;
  directory: Directory | null;
  locked: boolean;
  note?: string;
}

const TEXT = {
  module: 'Giveaways',
  settings: 'Giveaway settings',
  settingsDesc: 'Who can run giveaways and how every giveaway on this server behaves.',
  creators: 'Giveaway Creator Roles',
  creatorsDesc: 'Roles that can create, schedule and reroll giveaways. Up to 5 roles may be set.',
  managers: 'Giveaway Manager Roles',
  managersDesc: 'Roles that have all permissions in the bot, including editing and deleting giveaways, schedules and templates. Up to 5 roles may be set.',
  language: 'Language',
  languageDesc: 'The language the bot uses in your server is set in the server settings page.',
  captcha: 'Require Captcha Completion',
  captchaDesc: 'Every new giveaway asks participants to solve a captcha. This stops most people who use scripts to enter automatically.',
  featured: 'Featured',
  publicG: 'Public Giveaways',
  publicDesc: 'Publicly list your giveaways on the Giveaways page, with your server invite. The invite is made for a random channel unless you pick one below.',
  inviteChannel: 'Invite channel',
  noneChannel: 'A channel picked by the bot',
  defaultTemplate: 'Default Giveaway Template',
  defaultTemplateDesc: 'Select a template to apply to all new giveaways.',
  noTemplate: 'No default template',
  dmHost: 'DM Giveaway Host',
  dmHostDesc: 'DM the giveaway host when a giveaway they hosted ends.',
  dmWinners: 'DM Giveaway Winners',
  dmWinnersDesc: 'DM the giveaway winners after a giveaway ends.',
  hostWin: 'Host Can Win',
  hostWinDesc: 'Let the person who started a giveaway enter and win it.',
  accountAge: 'Minimum account age (days)',
  accountAgeDesc: 'Every giveaway needs Discord accounts at least this old. 0 means no minimum.',
  counterTitle: 'Message Counter',
  counterDesc: 'Count the messages members send. This allows daily, weekly, monthly and total message requirements in your giveaways.',
  counterOn: 'Message Counter',
  counterRoles: 'Message Roles',
  counterRolesDesc: 'Roles the bot gives when a member sends a certain number of messages. The number must be a multiple of 50.',
  cooldown: 'Message Counter Cooldown',
  cooldownDesc: 'How long members wait between counted messages, so spamming does not inflate counts. 5 seconds to 24 hours.',
  blackChannels: 'Message Counter Blacklisted Channels',
  blackChannelsDesc: 'Channels or categories whose messages are not counted.',
  blackRoles: 'Message Counter Blacklisted Roles',
  blackRolesDesc: 'Messages from members with these roles are not counted.',
  minChars: 'Message Counter Minimum Characters',
  minCharsDesc: 'Characters a message needs to be counted. Spaces are not counted and a custom emoji counts as 1.',
  minWords: 'Message Counter Minimum Words',
  minWordsDesc: 'Words a message needs to be counted.',
  templates: 'Templates',
  templatesDesc: 'Saved sets of giveaway options. Save one from the form below, then pick it when you create a giveaway.',
  noTemplates: 'No templates yet.',
  remove: 'Remove',
  add: 'Add',
  messages: 'Messages',
  role: 'Role',
  roles: 'Roles',
  entries: 'Entries',
  create: 'Create giveaway',
  createDesc: 'Fill in the form and the bot posts the giveaway in the channel you pick.',
  prefill: 'Pre-fill With Giveaway Template Options',
  prefillDesc: 'Pre-fill the saved options of a template into this giveaway.',
  prize: 'Prize',
  prizeDesc: 'The prize for this giveaway. Mentions are shown as plain text in embed titles.',
  endTime: 'End Time / Duration',
  endTimeDesc: 'End on a specific date and time, or after a duration. Between 1 minute and 1 year.',
  dateTime: 'Date & Time',
  duration: 'Duration',
  winners: 'Winners',
  winnersDesc: 'The number of winners for this giveaway. Between 1 and 25.',
  channel: 'Giveaway Channel',
  channelDesc: 'The channel this giveaway will be created in.',
  selectChannel: 'Select a Channel',
  hostText: 'Giveaway Host',
  hostTextDesc: 'Set the host of this giveaway. May be any text including user and role mentions. Off: you are the host.',
  extra: 'Extra Entries',
  extraDesc: 'Give selected roles extra entries to increase their chances of winning. Up to 10 roles, each with 1 to 250 entries.',
  stack: 'Stack entries',
  stackDesc: 'Add up the extra entries of every role a member has, instead of using the highest.',
  repeat: 'Repeat Duration',
  repeatDesc: 'Automatically repeat this giveaway. The next one is scheduled this long after this one ends.',
  drop: 'Giveaway Drop',
  dropDesc: 'Create a giveaway that ends as soon as the number of winners have entered (the first 10 to enter win, for example).',
  minP: 'Minimum Participants',
  minPDesc: 'If fewer members than this enter, the giveaway is cancelled without winners.',
  maxP: 'Maximum Participants',
  maxPDesc: 'Only this many members can enter, and it ends as soon as the last spot is taken.',
  entryForm: 'Entry Form',
  entryFormDesc: 'Ask participants questions before they can enter (up to 3, one per line).',
  secret: 'Secret Code',
  secretDesc: 'Members must type this code to enter, like a password. It is not case sensitive.',
  reqRoles: 'Required Roles',
  reqRolesDesc: 'Participants need all of these roles to enter. Up to 10.',
  boosts: 'Required Server Boosts',
  boostsDesc: 'Participants must be boosting this server. Discord only tells the bot whether a member boosts, not how many times.',
  tag: 'Require Server Tag',
  tagDesc: 'Participants must wear this server\'s tag to enter.',
  level: 'Required Level',
  levelDesc: 'Participants must be at or above this level (needs the Leveling module).',
  invites: 'Required Invites',
  invitesDesc: 'Participants must have invited this many members (needs the invite tracker).',
  daily: 'Required Daily Messages',
  dailyDesc: 'Messages participants must send on the day they enter (needs the message counter).',
  weekly: 'Required Weekly Messages',
  weeklyDesc: 'Messages participants must send in the week they enter.',
  monthly: 'Required Monthly Messages',
  monthlyDesc: 'Messages participants must send in the month they enter.',
  total: 'Required Total Messages',
  totalDesc: 'Messages participants must have sent in total.',
  accAge: 'Required Account Age',
  accAgeDesc: 'Participants need a Discord account at least this many days old.',
  serverTime: 'Required Time In Server',
  serverTimeDesc: 'Participants need to have been in this server at least this many days.',
  voice: 'Required Voice Time',
  voiceDesc: 'Minutes participants must have spent in voice channels (needs Server Statistics).',
  votes: 'Required Votes',
  votesDesc: 'Votes for this server on top.gg that participants need. Votes are counted by the bot when top.gg reports them.',
  bypass: 'Requirement Bypass Roles',
  bypassDesc: 'Roles that let participants join without meeting any requirement. They still need to pass the server-wide account age.',
  blacklist: 'Blacklisted Roles',
  blacklistDesc: 'Roles that block participants from joining this giveaway.',
  image: 'Giveaway Embed Image',
  imageDesc: 'An https image link to show at the bottom of the giveaway embed.',
  thumb: 'Giveaway Embed Thumbnail',
  thumbDesc: 'An https image link to show at the top right of the giveaway embed.',
  color: 'Giveaway Embed Color',
  colorDesc: 'The color of the giveaway embed while it is active.',
  endColor: 'Giveaway End Embed Color',
  endColorDesc: 'The color of the giveaway embed after it ends.',
  emoji: 'Giveaway Emoji',
  emojiDesc: 'The emoji on the Enter button: a normal emoji or a custom one written <:name:id>.',
  createMsg: 'Giveaway Create Message',
  createMsgDesc: 'Send a custom message beneath the giveaway message. May include user and role mentions.',
  winnerDm: 'Giveaway Winner DM Message',
  winnerDmDesc: 'A message from the host added to the DM winners get, such as how to claim the prize. Up to 300 characters.',
  winnerRoles: 'Giveaway Winner Roles',
  winnerRolesDesc: 'Roles given to all winners when the giveaway ends. Up to 10.',
  winnerRolesRemove: 'Giveaway Winner Roles Remove Duration',
  winnerRolesRemoveDesc: 'Take the winner roles away again after this long (15 minutes to 1 year).',
  claim: 'Claim Time',
  claimDesc: 'Give winners a Claim button and the time they have to press it. Winners who do not claim in time are replaced automatically.',
  winnerForm: 'Winner Form',
  winnerFormDesc: 'Ask winners to fill in a form, like an email or shipping address (up to 5 questions, one per line).',
  thread: 'Create Giveaway Winner Thread',
  threadDesc: 'Create a thread that includes the winners and the host.',
  threadType: 'Giveaway Winner Thread Type',
  threadTypeDesc: 'Private threads are visible only to the winners, the host and server admins.',
  threadClose: 'Giveaway Winner Thread Close Duration',
  threadCloseDesc: 'Close the thread automatically after this long (5 minutes to 100 days).',
  threadMsg: 'Giveaway Winner Thread Message',
  threadMsgDesc: 'A custom message in the winner thread, such as how to claim the prize.',
  confirmMsg: 'Giveaway Entry Confirmation Message',
  confirmMsgDesc: 'A message from the host in the entry confirmation. Up to 300 characters.',
  denyMsg: 'Giveaway Entry Deny Message',
  denyMsgDesc: 'A message from the host when an entry is denied. Up to 300 characters.',
  removeMsg: 'Giveaway Entry Remove Message',
  removeMsgDesc: 'A message from the host when an entry is removed. Up to 300 characters.',
  persist: 'Persist Entries',
  persistDesc: 'Freeze entries at the moment members join: losing a role or a requirement later does not remove them from the draw.',
  start: 'Start later',
  startDesc: 'Schedule the giveaway to start after this delay instead of right now.',
  saveTemplate: 'Save as template',
  templateName: 'Template name',
  submit: 'Create giveaway',
  endNow: 'End a giveaway now',
  endNowDesc: 'Paste the id from the footer of the giveaway message (8 characters). Reroll and delete are in the /giveaway command.',
  endButton: 'End now',
  giveawayId: 'Giveaway id',
  needChannel: 'Pick a channel.',
  needPrize: 'Write a prize.',
  needTime: 'Pick when it ends.',
};

type Choice = { value: string; label: string };
const UNITS = [{ value: '60000', label: 'minutes' }, { value: '3600000', label: 'hours' }, { value: '86400000', label: 'days' }] as const;

/** A duration as a number and a unit. Reports milliseconds. */
function DurationField({ label, value, onChange, min, max, disabled }: { label: string; value: number; onChange: (ms: number) => void; min: number; max: number; disabled?: boolean }) {
  const unitOf = (ms: number): number => (ms % 86_400_000 === 0 && ms > 0 ? 86_400_000 : ms % 3_600_000 === 0 && ms > 0 ? 3_600_000 : 60_000);
  const [unit, setUnit] = useState(unitOf(value));
  const n = Math.round(value / unit);
  const bad = value < min || value > max;
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
      <Input label={label} type="number" min={1} value={String(n)} disabled={disabled} error={bad ? `${Math.ceil(min / 60000)} min – ${Math.floor(max / 86_400_000)} d` : undefined}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value)) * unit)} />
      <Select label="" aria-label="unit" value={String(unit)} disabled={disabled} options={UNITS.map((u) => ({ value: u.value, label: u.label }))}
        onChange={(e) => { const u = Number(e.target.value); setUnit(u); onChange(n * u); }} />
    </div>
  );
}

/** One option: a title, a description and a switch, with its fields underneath while it is on. */
function Opt({ title, desc, on, setOn, children, disabled, badge }: { title: string; desc: string; on: boolean; setOn: (v: boolean) => void; children?: ReactNode; disabled?: boolean; badge?: string }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line py-4 last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">{title}{badge ? <span className="rounded-full bg-warn/20 px-2 py-0.5 text-step--1 font-bold text-warn">{badge}</span> : null}</p>
          <p className="text-step--1 text-muted">{desc}</p>
        </div>
        <Toggle checked={on} onChange={setOn} label={title} hideLabel disabled={disabled} />
      </div>
      {on && children ? <div className="flex flex-col gap-3">{children}</div> : null}
    </div>
  );
}

interface FormState {
  prize: string; winners: number; mode: 'date' | 'duration'; durationMs: number; endAt: string; channelId: string | null;
  startOn: boolean; startMs: number;
  req: GiveawayRequirements; opt: GiveawayOptions;
  open: Record<string, boolean>;
  hostText: string; secret: string; questions: string; winnerQuestions: string; createMsg: string; winnerDm: string; threadMsg: string;
  confirmMsg: string; denyMsg: string; removeMsg: string; image: string; thumb: string;
  templateId: string;
}

const blank = (): FormState => ({
  prize: '', winners: 1, mode: 'duration', durationMs: 86_400_000, endAt: '', channelId: null, startOn: false, startMs: 3_600_000,
  req: { ...NO_REQUIREMENTS }, opt: { ...DEFAULT_GIVEAWAY_OPTIONS }, open: {},
  hostText: '', secret: '', questions: '', winnerQuestions: '', createMsg: '', winnerDm: '', threadMsg: '', confirmMsg: '', denyMsg: '', removeMsg: '', image: '', thumb: '', templateId: '',
});

const lines = (s: string): string[] => s.split('\n').map((x) => x.trim()).filter(Boolean);
const orNull = (on: boolean | undefined, s: string): string | null => (on && s.trim() ? s.trim() : null);

/** The giveaway the form describes, or the first thing wrong with it. */
function buildInput(f: FormState): { ok: true; value: ReturnType<typeof GiveawayCreateSchema.parse> } | { ok: false; error: string } {
  if (!f.prize.trim()) return { ok: false, error: TEXT.needPrize };
  if (!f.channelId) return { ok: false, error: TEXT.needChannel };
  const durationMs = f.mode === 'date' ? Date.parse(f.endAt) - Date.now() - (f.startOn ? f.startMs : 0) : f.durationMs;
  if (!Number.isFinite(durationMs)) return { ok: false, error: TEXT.needTime };
  const o = f.open;
  const opt: GiveawayOptions = {
    ...f.opt,
    hostText: orNull(o.host, f.hostText),
    secretCode: orNull(o.secret, f.secret),
    entryForm: o.form ? lines(f.questions).slice(0, GIVEAWAY_LIMITS.entryFormMax) : [],
    winnerForm: o.winnerForm ? lines(f.winnerQuestions).slice(0, GIVEAWAY_LIMITS.formQuestionsMax) : [],
    extraEntries: o.extra ? f.opt.extraEntries : [],
    repeatMs: o.repeat ? f.opt.repeatMs : null,
    minParticipants: o.min ? f.opt.minParticipants : null,
    maxParticipants: o.max ? f.opt.maxParticipants : null,
    createMessage: orNull(o.createMsg, f.createMsg),
    winnerDmMessage: orNull(o.winnerDm, f.winnerDm),
    winnerRoleIds: o.winnerRoles ? f.opt.winnerRoleIds : [],
    winnerRoleRemoveMs: o.winnerRoles && o.winnerRemove ? f.opt.winnerRoleRemoveMs : null,
    claimMs: o.claim ? f.opt.claimMs : null,
    winnerThread: { ...f.opt.winnerThread, closeMs: o.threadClose ? f.opt.winnerThread.closeMs : null, message: orNull(o.threadMsg, f.threadMsg) },
    entryConfirmMessage: orNull(o.confirm, f.confirmMsg),
    entryDenyMessage: orNull(o.deny, f.denyMsg),
    entryRemoveMessage: orNull(o.remove, f.removeMsg),
    embed: { ...f.opt.embed, imageUrl: orNull(o.image, f.image), thumbnailUrl: orNull(o.thumb, f.thumb) },
  };
  const parsed = GiveawayCreateSchema.safeParse({ channelId: f.channelId, prize: f.prize, winners: f.winners, durationMs: Math.round(durationMs), startInMs: f.startOn ? f.startMs : null, requirements: f.req, options: opt });
  if (!parsed.success) return { ok: false, error: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'form'}: ${i.message}`).join('; ') };
  return { ok: true, value: parsed.data };
}

export function GiveawaySettings(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<GiveawaysConfig>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as GiveawaysConfig); }, [saved]);

  const patch = changedKeys(p.config as unknown as Record<string, unknown>, draft as unknown as Record<string, unknown>);
  const dirty = Object.keys(patch).length > 0 || enabled !== p.enabled;
  const off = p.locked || busy;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled) ok = (await submit('giveaways', { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit('giveaways', { kind: 'module.config', patch })) === 'applied';
    if (ok) router.refresh();
  }
  const set = <K extends keyof GiveawaysConfig>(k: K, v: GiveawaysConfig[K]): void => setDraft((d) => ({ ...d, [k]: v }));
  const setCounter = (part: Partial<GiveawaysConfig['messageCounter']>): void => setDraft((d) => ({ ...d, messageCounter: { ...d.messageCounter, ...part } }));

  const dir = p.directory;
  const roles: Choice[] | null = dir ? roleChoices(dir) : null;
  const textChannels: Choice[] | null = dir ? channelChoices(dir, 'text') : null;
  const anyChannels: Choice[] | null = dir ? [...channelChoices(dir, 'any'), ...channelChoices(dir, 'category')] : null;
  const c = draft;
  const mc = c.messageCounter;

  // ------------------------------------------------------------ the create form
  const [f, setF] = useState<FormState>(blank);
  const [templateName, setTemplateName] = useState('');
  const [endId, setEndId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const upd = (part: Partial<FormState>): void => setF((x) => ({ ...x, ...part }));
  const setOpen = (k: string, v: boolean): void => setF((x) => ({ ...x, open: { ...x.open, [k]: v } }));
  const setReq = (part: Partial<GiveawayRequirements>): void => setF((x) => ({ ...x, req: { ...x.req, ...part } }));
  const setOpt = (part: Partial<GiveawayOptions>): void => setF((x) => ({ ...x, opt: { ...x.opt, ...part } }));
  const num = (k: 'minLevel' | 'minInvites' | 'minAccountAgeDays' | 'minServerDays' | 'dailyMessages' | 'weeklyMessages' | 'monthlyMessages' | 'totalMessages' | 'voiceMinutes' | 'votes', title: string, desc: string, max: number) => (
    <Opt title={title} desc={desc} on={f.req[k] > 0} setOn={(v) => setReq({ [k]: v ? 1 : 0 })} disabled={off}>
      <NumField label={title} value={f.req[k]} onChange={(v) => setReq({ [k]: v ?? 1 })} min={1} max={max} disabled={off} />
    </Opt>
  );
  const text = (key: string, title: string, desc: string, valueKey: 'createMsg' | 'winnerDm' | 'threadMsg' | 'confirmMsg' | 'denyMsg' | 'removeMsg', maxLen: number) => (
    <Opt title={title} desc={desc} on={!!f.open[key]} setOn={(v) => setOpen(key, v)} disabled={off}>
      <Textarea label={title} value={f[valueKey]} maxLength={maxLen} disabled={off} onChange={(e) => upd({ [valueKey]: e.target.value } as Partial<FormState>)} />
    </Opt>
  );

  function loadTemplate(id: string) {
    const tpl = c.templates.find((x) => x.id === id);
    if (!tpl) return upd({ templateId: '' });
    const req = normalizeRequirements(tpl.requirements);
    const opt = normalizeOptions(tpl.options);
    const open: Record<string, boolean> = {
      host: opt.hostText !== null, secret: opt.secretCode !== null, form: opt.entryForm.length > 0, winnerForm: opt.winnerForm.length > 0, extra: opt.extraEntries.length > 0,
      repeat: opt.repeatMs !== null, min: opt.minParticipants !== null, max: opt.maxParticipants !== null, createMsg: opt.createMessage !== null, winnerDm: opt.winnerDmMessage !== null,
      winnerRoles: opt.winnerRoleIds.length > 0, winnerRemove: opt.winnerRoleRemoveMs !== null, claim: opt.claimMs !== null, threadClose: opt.winnerThread.closeMs !== null,
      threadMsg: opt.winnerThread.message !== null, confirm: opt.entryConfirmMessage !== null, deny: opt.entryDenyMessage !== null, remove: opt.entryRemoveMessage !== null,
      image: opt.embed.imageUrl !== null, thumb: opt.embed.thumbnailUrl !== null,
    };
    setF((x) => ({
      ...x, templateId: id, winners: tpl.winners, durationMs: tpl.durationMs ?? x.durationMs, mode: tpl.durationMs ? 'duration' : x.mode, channelId: tpl.channelId ?? x.channelId, req, opt, open,
      hostText: opt.hostText ?? '', secret: opt.secretCode ?? '', questions: opt.entryForm.join('\n'), winnerQuestions: opt.winnerForm.join('\n'), createMsg: opt.createMessage ?? '',
      winnerDm: opt.winnerDmMessage ?? '', threadMsg: opt.winnerThread.message ?? '', confirmMsg: opt.entryConfirmMessage ?? '', denyMsg: opt.entryDenyMessage ?? '', removeMsg: opt.entryRemoveMessage ?? '',
      image: opt.embed.imageUrl ?? '', thumb: opt.embed.thumbnailUrl ?? '',
    }));
  }

  function addTemplate() {
    const built = buildInput({ ...f, prize: f.prize || 'template', channelId: f.channelId ?? '100000000000000000' });
    if (!built.ok) return setFormError(built.error);
    if (!templateName.trim()) return;
    const id = Array.from({ length: 8 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
    const v = built.value;
    set('templates', [...c.templates, { id, name: templateName.trim().slice(0, GIVEAWAY_LIMITS.templateNameMax), winners: v.winners, durationMs: f.mode === 'duration' ? v.durationMs : null, channelId: f.channelId, requirements: v.requirements as Record<string, unknown>, options: v.options as unknown as Record<string, unknown> }]);
    setTemplateName('');
    setFormError(null);
  }

  async function createGiveaway() {
    const built = buildInput(f);
    if (!built.ok) return setFormError(built.error);
    setFormError(null);
    if ((await submit('giveaways', { kind: 'giveaway.create', giveaway: built.value })) === 'applied') setF(blank());
  }

  return (
    <div className="flex flex-col gap-10">
      <section aria-label={t.moduleOn}>
        <FeatureRow label={TEXT.module} description={p.locked ? t.lockedBody : undefined} status={enabled ? { kind: 'enabled' } : { kind: 'disabled' }} locked={p.locked}
          labels={{ enabled: t.on, disabled: t.off, usage: '{used} / {max}', locked: t.locked }}
          control={<Toggle checked={enabled} onChange={setEnabled} label={t.moduleOn} hideLabel disabled={off} />} />
      </section>
      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}
      {dir ? null : <p className="text-step--1 text-warn">{t.noDirectory}</p>}

      {/* ---------------------------------------------------------- settings */}
      <Group title={TEXT.settings} desc={TEXT.settingsDesc}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={TEXT.creators} desc={TEXT.creatorsDesc}><ChipPicker label={TEXT.creators} value={c.creatorRoleIds} onChange={(v) => set('creatorRoleIds', v)} choices={roles} max={GIVEAWAY_LIMITS.accessRolesMax} disabled={off} t={t} /></Card>
          <Card title={TEXT.managers} desc={TEXT.managersDesc}><ChipPicker label={TEXT.managers} value={c.managerRoleIds} onChange={(v) => set('managerRoleIds', v)} choices={roles} max={GIVEAWAY_LIMITS.accessRolesMax} disabled={off} t={t} /></Card>
          <Card title={TEXT.language} desc={TEXT.languageDesc} />
          <Card title={TEXT.captcha} desc={TEXT.captchaDesc} right={<Toggle checked={c.requireCaptcha} onChange={(v) => set('requireCaptcha', v)} label={TEXT.captcha} hideLabel disabled={off} />} />
          <Card title={TEXT.publicG} desc={TEXT.publicDesc} right={<Toggle checked={c.publicGiveaways} onChange={(v) => set('publicGiveaways', v)} label={TEXT.publicG} hideLabel disabled={off} />}>
            {c.publicGiveaways ? <IdSelect label={TEXT.inviteChannel} value={c.publicInviteChannelId} onChange={(v) => set('publicInviteChannelId', v)} choices={textChannels} none={TEXT.noneChannel} disabled={off} t={t} /> : null}
          </Card>
          <Card title={TEXT.defaultTemplate} desc={TEXT.defaultTemplateDesc}>
            <Select label={TEXT.defaultTemplate} value={c.defaultTemplateId ?? ''} disabled={off} options={[{ value: '', label: TEXT.noTemplate }, ...c.templates.map((x) => ({ value: x.id, label: x.name }))]}
              onChange={(e) => set('defaultTemplateId', e.target.value || null)} />
          </Card>
          <Card title={TEXT.dmHost} desc={TEXT.dmHostDesc} right={<Toggle checked={c.dmHost} onChange={(v) => set('dmHost', v)} label={TEXT.dmHost} hideLabel disabled={off} />} />
          <Card title={TEXT.dmWinners} desc={TEXT.dmWinnersDesc} right={<Toggle checked={c.dmWinners} onChange={(v) => set('dmWinners', v)} label={TEXT.dmWinners} hideLabel disabled={off} />} />
          <Card title={TEXT.hostWin} desc={TEXT.hostWinDesc} right={<Toggle checked={c.hostCanWin} onChange={(v) => set('hostCanWin', v)} label={TEXT.hostWin} hideLabel disabled={off} />} />
          <Card title={TEXT.accountAge} desc={TEXT.accountAgeDesc}><NumField label={TEXT.accountAge} value={c.minAccountAgeDays} onChange={(v) => set('minAccountAgeDays', v ?? 0)} min={0} max={365} disabled={off} /></Card>
        </div>
      </Group>

      {/* ---------------------------------------------------------- message counter */}
      <Group title={TEXT.counterTitle} desc={TEXT.counterDesc}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={TEXT.counterOn} desc={TEXT.counterDesc} right={<Toggle checked={mc.enabled} onChange={(v) => setCounter({ enabled: v })} label={TEXT.counterOn} hideLabel disabled={off} />} />
          <Card title={TEXT.counterRoles} desc={TEXT.counterRolesDesc}>
            <ul className="flex flex-col gap-2">
              {mc.roles.map((r, i) => (
                <li key={`${r.messages}-${i}`} className="flex items-center justify-between gap-2 rounded-control border border-edge bg-raised px-3 py-2 text-step--1">
                  <span>{r.messages} {TEXT.messages.toLowerCase()} → {r.roleIds.map((id) => roles?.find((x) => x.value === id)?.label ?? id).join(', ')}</span>
                  <Button variant="secondary" size="sm" disabled={off} onClick={() => setCounter({ roles: mc.roles.filter((_, j) => j !== i) })}>{TEXT.remove}</Button>
                </li>
              ))}
            </ul>
            <MessageRoleAdder roles={roles} disabled={off || mc.roles.length >= MESSAGE_COUNTER_LIMITS.roleCountsMax} t={t} onAdd={(messages, roleIds) => setCounter({ roles: [...mc.roles, { messages, roleIds }].sort((a, b) => a.messages - b.messages) })} />
          </Card>
          <Card title={TEXT.cooldown} desc={TEXT.cooldownDesc}><NumField label={`${TEXT.cooldown} (s)`} value={mc.cooldownSec} onChange={(v) => setCounter({ cooldownSec: v ?? 0 })} min={0} max={MESSAGE_COUNTER_LIMITS.cooldownMaxSec} hint="0 = off" disabled={off} /></Card>
          <Card title={TEXT.blackChannels} desc={TEXT.blackChannelsDesc}><ChipPicker label={TEXT.blackChannels} value={mc.blacklistedChannelIds} onChange={(v) => setCounter({ blacklistedChannelIds: v })} choices={anyChannels} max={MESSAGE_COUNTER_LIMITS.blacklistChannelsMax} disabled={off} t={t} /></Card>
          <Card title={TEXT.blackRoles} desc={TEXT.blackRolesDesc}><ChipPicker label={TEXT.blackRoles} value={mc.blacklistedRoleIds} onChange={(v) => setCounter({ blacklistedRoleIds: v })} choices={roles} max={MESSAGE_COUNTER_LIMITS.blacklistRolesMax} disabled={off} t={t} /></Card>
          <Card title={TEXT.minChars} desc={TEXT.minCharsDesc}><NumField label={TEXT.minChars} value={mc.minChars} onChange={(v) => setCounter({ minChars: v ?? 0 })} min={0} max={MESSAGE_COUNTER_LIMITS.minCharsMax} hint="0 = off" disabled={off} /></Card>
          <Card title={TEXT.minWords} desc={TEXT.minWordsDesc}><NumField label={TEXT.minWords} value={mc.minWords} onChange={(v) => setCounter({ minWords: v ?? 0 })} min={0} max={MESSAGE_COUNTER_LIMITS.minWordsMax} hint="0 = off" disabled={off} /></Card>
        </div>
      </Group>

      {/* ---------------------------------------------------------- templates */}
      <Group title={TEXT.templates} desc={TEXT.templatesDesc}>
        {c.templates.length === 0 ? <p className="text-muted">{TEXT.noTemplates}</p> : (
          <ul className="flex flex-col gap-2">
            {c.templates.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 rounded-control border border-edge bg-raised px-3 py-2">
                <span className="font-semibold">{x.name}</span>
                <Button variant="secondary" size="sm" disabled={off} onClick={() => setDraft((d) => ({ ...d, templates: d.templates.filter((y) => y.id !== x.id), defaultTemplateId: d.defaultTemplateId === x.id ? null : d.defaultTemplateId }))}>{TEXT.remove}</Button>
              </li>
            ))}
          </ul>
        )}
      </Group>

      {/* ---------------------------------------------------------- create form */}
      <Group title={TEXT.create} desc={TEXT.createDesc}>
        <div className="flex flex-col rounded-panel border border-line bg-surface px-5">
          <Opt title={TEXT.prefill} desc={TEXT.prefillDesc} on={f.templateId !== ''} setOn={(v) => (v ? loadTemplate(c.templates[0]?.id ?? '') : upd({ templateId: '' }))} disabled={off || c.templates.length === 0}>
            <Select label={TEXT.templates} value={f.templateId} options={c.templates.map((x) => ({ value: x.id, label: x.name }))} onChange={(e) => loadTemplate(e.target.value)} />
          </Opt>
          <div className="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
            <Textarea label={`${TEXT.prize} *`} hint={TEXT.prizeDesc} value={f.prize} maxLength={GIVEAWAY_LIMITS.prizeMax} disabled={off} onChange={(e) => upd({ prize: e.target.value })} />
            <NumField label={`${TEXT.winners} *`} hint={TEXT.winnersDesc} value={f.winners} onChange={(v) => upd({ winners: v ?? 1 })} min={1} max={GIVEAWAY_LIMITS.winnersMax} disabled={off} />
          </div>
          <div className="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <p className="font-semibold">{TEXT.endTime} *</p>
              <p className="text-step--1 text-muted">{TEXT.endTimeDesc}</p>
              <div className="flex gap-2">
                <Button size="sm" variant={f.mode === 'date' ? 'primary' : 'secondary'} onClick={() => upd({ mode: 'date' })}>{TEXT.dateTime}</Button>
                <Button size="sm" variant={f.mode === 'duration' ? 'primary' : 'secondary'} onClick={() => upd({ mode: 'duration' })}>{TEXT.duration}</Button>
              </div>
              {f.mode === 'date'
                ? <Input label={TEXT.dateTime} type="datetime-local" value={f.endAt} disabled={off} onChange={(e) => upd({ endAt: e.target.value })} />
                : <DurationField label={TEXT.duration} value={f.durationMs} onChange={(ms) => upd({ durationMs: ms })} min={GIVEAWAY_LIMITS.durationMinMs} max={GIVEAWAY_LIMITS.durationMaxMs} disabled={off} />}
            </div>
            <IdSelect label={`${TEXT.channel} *`} value={f.channelId} onChange={(v) => upd({ channelId: v })} choices={textChannels} none={TEXT.selectChannel} disabled={off} t={t} />
          </div>
          <Opt title={TEXT.start} desc={TEXT.startDesc} on={f.startOn} setOn={(v) => upd({ startOn: v })} disabled={off}>
            <DurationField label={TEXT.start} value={f.startMs} onChange={(ms) => upd({ startMs: ms })} min={GIVEAWAY_LIMITS.startDelayMinMs} max={GIVEAWAY_LIMITS.startDelayMaxMs} disabled={off} />
          </Opt>
          <Opt title={TEXT.captcha} badge={TEXT.featured} desc={TEXT.captchaDesc} on={f.opt.captcha || c.requireCaptcha} setOn={(v) => setOpt({ captcha: v })} disabled={off || c.requireCaptcha} />
          <Opt title={TEXT.hostText} desc={TEXT.hostTextDesc} on={!!f.open.host} setOn={(v) => setOpen('host', v)} disabled={off}>
            <Input label={TEXT.hostText} value={f.hostText} maxLength={GIVEAWAY_LIMITS.hostTextMax} disabled={off} onChange={(e) => upd({ hostText: e.target.value })} />
          </Opt>
          <Opt title={TEXT.extra} desc={TEXT.extraDesc} on={!!f.open.extra} setOn={(v) => setOpen('extra', v)} disabled={off}>
            <ExtraEntries value={f.opt.extraEntries} onChange={(v) => setOpt({ extraEntries: v })} roles={roles} disabled={off} t={t} />
            <div className="flex items-center gap-3"><Toggle checked={f.opt.stackEntries} onChange={(v) => setOpt({ stackEntries: v })} label={TEXT.stack} disabled={off} /><span className="text-step--1 text-muted">{TEXT.stackDesc}</span></div>
          </Opt>
          <Opt title={TEXT.repeat} badge={TEXT.featured} desc={TEXT.repeatDesc} on={!!f.open.repeat} setOn={(v) => { setOpen('repeat', v); if (v && f.opt.repeatMs === null) setOpt({ repeatMs: 86_400_000 }); }} disabled={off}>
            <DurationField label={TEXT.repeat} value={f.opt.repeatMs ?? 86_400_000} onChange={(ms) => setOpt({ repeatMs: ms })} min={GIVEAWAY_LIMITS.repeatMinMs} max={GIVEAWAY_LIMITS.repeatMaxMs} disabled={off} />
          </Opt>
          <Opt title={TEXT.drop} desc={TEXT.dropDesc} on={f.opt.drop} setOn={(v) => setOpt({ drop: v })} disabled={off} />
          <Opt title={TEXT.minP} desc={TEXT.minPDesc} on={!!f.open.min} setOn={(v) => { setOpen('min', v); if (v && f.opt.minParticipants === null) setOpt({ minParticipants: 2 }); }} disabled={off}>
            <NumField label={TEXT.minP} value={f.opt.minParticipants} onChange={(v) => setOpt({ minParticipants: v ?? 1 })} min={1} max={GIVEAWAY_LIMITS.participantsMax} disabled={off} />
          </Opt>
          <Opt title={TEXT.maxP} desc={TEXT.maxPDesc} on={!!f.open.max} setOn={(v) => { setOpen('max', v); if (v && f.opt.maxParticipants === null) setOpt({ maxParticipants: 100 }); }} disabled={off}>
            <NumField label={TEXT.maxP} value={f.opt.maxParticipants} onChange={(v) => setOpt({ maxParticipants: v ?? 1 })} min={1} max={GIVEAWAY_LIMITS.participantsMax} disabled={off} />
          </Opt>
          <Opt title={TEXT.entryForm} desc={TEXT.entryFormDesc} on={!!f.open.form} setOn={(v) => setOpen('form', v)} disabled={off}>
            <Textarea label={TEXT.entryForm} value={f.questions} disabled={off} onChange={(e) => upd({ questions: e.target.value })} />
          </Opt>
          <Opt title={TEXT.secret} desc={TEXT.secretDesc} on={!!f.open.secret} setOn={(v) => setOpen('secret', v)} disabled={off}>
            <Input label={TEXT.secret} value={f.secret} maxLength={GIVEAWAY_LIMITS.secretCodeMax} disabled={off} onChange={(e) => upd({ secret: e.target.value })} />
          </Opt>
          <Opt title={TEXT.reqRoles} desc={TEXT.reqRolesDesc} on={f.req.roleIds.length > 0 || !!f.open.reqRoles} setOn={(v) => { setOpen('reqRoles', v); if (!v) setReq({ roleIds: [] }); }} disabled={off}>
            <ChipPicker label={TEXT.reqRoles} value={f.req.roleIds} onChange={(v) => setReq({ roleIds: v })} choices={roles} max={GIVEAWAY_LIMITS.requiredRolesMax} disabled={off} t={t} />
          </Opt>
          <Opt title={TEXT.boosts} desc={TEXT.boostsDesc} on={f.req.minBoosts > 0} setOn={(v) => setReq({ minBoosts: v ? 1 : 0 })} disabled={off} />
          <Opt title={TEXT.tag} badge={TEXT.featured} desc={TEXT.tagDesc} on={f.req.requireServerTag} setOn={(v) => setReq({ requireServerTag: v })} disabled={off} />
          {num('minLevel', TEXT.level, TEXT.levelDesc, GIVEAWAY_LIMITS.levelMax)}
          {num('minInvites', TEXT.invites, TEXT.invitesDesc, GIVEAWAY_LIMITS.invitesMax)}
          {num('dailyMessages', TEXT.daily, TEXT.dailyDesc, GIVEAWAY_LIMITS.messagesMax)}
          {num('weeklyMessages', TEXT.weekly, TEXT.weeklyDesc, GIVEAWAY_LIMITS.messagesMax)}
          {num('monthlyMessages', TEXT.monthly, TEXT.monthlyDesc, GIVEAWAY_LIMITS.messagesMax)}
          {num('totalMessages', TEXT.total, TEXT.totalDesc, GIVEAWAY_LIMITS.messagesMax)}
          {num('minAccountAgeDays', TEXT.accAge, TEXT.accAgeDesc, GIVEAWAY_LIMITS.daysMax)}
          {num('minServerDays', TEXT.serverTime, TEXT.serverTimeDesc, GIVEAWAY_LIMITS.daysMax)}
          {num('voiceMinutes', TEXT.voice, TEXT.voiceDesc, GIVEAWAY_LIMITS.voiceMinutesMax)}
          {num('votes', TEXT.votes, TEXT.votesDesc, GIVEAWAY_LIMITS.votesMax)}
          <Opt title={TEXT.bypass} desc={TEXT.bypassDesc} on={f.req.bypassRoleIds.length > 0 || !!f.open.bypass} setOn={(v) => { setOpen('bypass', v); if (!v) setReq({ bypassRoleIds: [] }); }} disabled={off}>
            <ChipPicker label={TEXT.bypass} value={f.req.bypassRoleIds} onChange={(v) => setReq({ bypassRoleIds: v })} choices={roles} max={GIVEAWAY_LIMITS.bypassRolesMax} disabled={off} t={t} />
          </Opt>
          <Opt title={TEXT.blacklist} desc={TEXT.blacklistDesc} on={f.req.blacklistedRoleIds.length > 0 || !!f.open.black} setOn={(v) => { setOpen('black', v); if (!v) setReq({ blacklistedRoleIds: [] }); }} disabled={off}>
            <ChipPicker label={TEXT.blacklist} value={f.req.blacklistedRoleIds} onChange={(v) => setReq({ blacklistedRoleIds: v })} choices={roles} max={GIVEAWAY_LIMITS.blacklistRolesMax} disabled={off} t={t} />
          </Opt>
          <Opt title={TEXT.image} desc={TEXT.imageDesc} on={!!f.open.image} setOn={(v) => setOpen('image', v)} disabled={off}>
            <Input label={TEXT.image} value={f.image} placeholder="https://" disabled={off} onChange={(e) => upd({ image: e.target.value })} />
          </Opt>
          <Opt title={TEXT.thumb} desc={TEXT.thumbDesc} on={!!f.open.thumb} setOn={(v) => setOpen('thumb', v)} disabled={off}>
            <Input label={TEXT.thumb} value={f.thumb} placeholder="https://" disabled={off} onChange={(e) => upd({ thumb: e.target.value })} />
          </Opt>
          <div className="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
            <Input label={TEXT.color} hint={TEXT.colorDesc} value={f.opt.embed.color} disabled={off} onChange={(e) => setOpt({ embed: { ...f.opt.embed, color: e.target.value } })} />
            <Input label={TEXT.endColor} hint={TEXT.endColorDesc} value={f.opt.embed.endColor} disabled={off} onChange={(e) => setOpt({ embed: { ...f.opt.embed, endColor: e.target.value } })} />
            <Input label={TEXT.emoji} hint={TEXT.emojiDesc} value={f.opt.emoji} disabled={off} onChange={(e) => setOpt({ emoji: e.target.value.trim() })} />
          </div>
          {text('createMsg', TEXT.createMsg, TEXT.createMsgDesc, 'createMsg', GIVEAWAY_LIMITS.createMessageMax)}
          {text('winnerDm', TEXT.winnerDm, TEXT.winnerDmDesc, 'winnerDm', GIVEAWAY_LIMITS.shortMessageMax)}
          <Opt title={TEXT.winnerRoles} desc={TEXT.winnerRolesDesc} on={!!f.open.winnerRoles} setOn={(v) => setOpen('winnerRoles', v)} disabled={off}>
            <ChipPicker label={TEXT.winnerRoles} value={f.opt.winnerRoleIds} onChange={(v) => setOpt({ winnerRoleIds: v })} choices={roles} max={GIVEAWAY_LIMITS.winnerRolesMax} disabled={off} t={t} />
          </Opt>
          {f.open.winnerRoles ? (
            <Opt title={TEXT.winnerRolesRemove} desc={TEXT.winnerRolesRemoveDesc} on={!!f.open.winnerRemove} setOn={(v) => { setOpen('winnerRemove', v); if (v && f.opt.winnerRoleRemoveMs === null) setOpt({ winnerRoleRemoveMs: 86_400_000 }); }} disabled={off}>
              <DurationField label={TEXT.winnerRolesRemove} value={f.opt.winnerRoleRemoveMs ?? 86_400_000} onChange={(ms) => setOpt({ winnerRoleRemoveMs: ms })} min={GIVEAWAY_LIMITS.winnerRoleRemoveMinMs} max={GIVEAWAY_LIMITS.winnerRoleRemoveMaxMs} disabled={off} />
            </Opt>
          ) : null}
          <Opt title={TEXT.claim} desc={TEXT.claimDesc} on={!!f.open.claim} setOn={(v) => { setOpen('claim', v); if (v && f.opt.claimMs === null) setOpt({ claimMs: 3_600_000 }); }} disabled={off}>
            <DurationField label={TEXT.claim} value={f.opt.claimMs ?? 3_600_000} onChange={(ms) => setOpt({ claimMs: ms })} min={GIVEAWAY_LIMITS.claimMinMs} max={GIVEAWAY_LIMITS.claimMaxMs} disabled={off} />
          </Opt>
          <Opt title={TEXT.winnerForm} desc={TEXT.winnerFormDesc} on={!!f.open.winnerForm} setOn={(v) => setOpen('winnerForm', v)} disabled={off}>
            <Textarea label={TEXT.winnerForm} value={f.winnerQuestions} disabled={off} onChange={(e) => upd({ winnerQuestions: e.target.value })} />
          </Opt>
          <Opt title={TEXT.thread} desc={TEXT.threadDesc} on={f.opt.winnerThread.enabled} setOn={(v) => setOpt({ winnerThread: { ...f.opt.winnerThread, enabled: v } })} disabled={off}>
            <Select label={TEXT.threadType} value={f.opt.winnerThread.type} disabled={off} options={[{ value: 'private', label: 'Private' }, { value: 'public', label: 'Public' }]} onChange={(e) => setOpt({ winnerThread: { ...f.opt.winnerThread, type: e.target.value as 'public' | 'private' } })} />
            <p className="text-step--1 text-muted">{TEXT.threadTypeDesc}</p>
            <Opt title={TEXT.threadClose} desc={TEXT.threadCloseDesc} on={!!f.open.threadClose} setOn={(v) => { setOpen('threadClose', v); if (v && f.opt.winnerThread.closeMs === null) setOpt({ winnerThread: { ...f.opt.winnerThread, closeMs: 86_400_000 } }); }} disabled={off}>
              <DurationField label={TEXT.threadClose} value={f.opt.winnerThread.closeMs ?? 86_400_000} onChange={(ms) => setOpt({ winnerThread: { ...f.opt.winnerThread, closeMs: ms } })} min={GIVEAWAY_LIMITS.threadCloseMinMs} max={GIVEAWAY_LIMITS.threadCloseMaxMs} disabled={off} />
            </Opt>
            {text('threadMsg', TEXT.threadMsg, TEXT.threadMsgDesc, 'threadMsg', GIVEAWAY_LIMITS.createMessageMax)}
          </Opt>
          {text('confirm', TEXT.confirmMsg, TEXT.confirmMsgDesc, 'confirmMsg', GIVEAWAY_LIMITS.shortMessageMax)}
          {text('deny', TEXT.denyMsg, TEXT.denyMsgDesc, 'denyMsg', GIVEAWAY_LIMITS.shortMessageMax)}
          {text('remove', TEXT.removeMsg, TEXT.removeMsgDesc, 'removeMsg', GIVEAWAY_LIMITS.shortMessageMax)}
          <Opt title={TEXT.persist} desc={TEXT.persistDesc} on={f.opt.persistEntries} setOn={(v) => setOpt({ persistEntries: v })} disabled={off} />
        </div>
        {formError ? <p role="alert" className="text-danger">{formError}</p> : null}
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="primary" loading={busy} disabled={off || !enabled || dirty} onClick={() => void createGiveaway()}>{TEXT.submit}</Button>
          <div className="flex items-end gap-2">
            <Input label={TEXT.templateName} value={templateName} maxLength={GIVEAWAY_LIMITS.templateNameMax} disabled={off} onChange={(e) => setTemplateName(e.target.value)} />
            <Button variant="secondary" disabled={off || !templateName.trim() || c.templates.length >= GIVEAWAY_LIMITS.templatesMax} onClick={addTemplate}>{TEXT.saveTemplate}</Button>
          </div>
        </div>
        {dirty ? <p className="text-step--1 text-muted">{t.unsaved}</p> : null}
      </Group>

      <Group title={TEXT.endNow} desc={TEXT.endNowDesc}>
        <div className="flex items-end gap-2">
          <Input label={TEXT.giveawayId} value={endId} maxLength={8} disabled={off} onChange={(e) => setEndId(e.target.value.trim().toLowerCase())} />
          <Button variant="secondary" disabled={off || !/^[a-z0-9]{8}$/.test(endId)} onClick={() => void submit('giveaways', { kind: 'giveaway.end', giveawayId: endId }).then((r) => { if (r === 'applied') setEndId(''); })}>{TEXT.endButton}</Button>
        </div>
      </Group>

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => { setDraft(p.config); setEnabled(p.enabled); }} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={p.locked || busy}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Pick a number of messages and some roles, then add the pair. Local state, so typing here never marks the page as changed. */
function MessageRoleAdder({ roles, disabled, onAdd, t }: { roles: Choice[] | null; disabled?: boolean; onAdd: (messages: number, roleIds: string[]) => void; t: Dict['dash'] }) {
  const [messages, setMessages] = useState<number | null>(MESSAGE_COUNTER_LIMITS.roleStep);
  const [ids, setIds] = useState<string[]>([]);
  const ok = messages !== null && messages >= MESSAGE_COUNTER_LIMITS.roleStep && messages % MESSAGE_COUNTER_LIMITS.roleStep === 0 && ids.length > 0;
  return (
    <div className="flex flex-col gap-2">
      <NumField label={TEXT.messages} value={messages} onChange={setMessages} min={MESSAGE_COUNTER_LIMITS.roleStep} max={GIVEAWAY_LIMITS.messagesMax} step={MESSAGE_COUNTER_LIMITS.roleStep} disabled={disabled} />
      <ChipPicker label={TEXT.roles} value={ids} onChange={setIds} choices={roles} max={MESSAGE_COUNTER_LIMITS.rolesPerCountMax} disabled={disabled} t={t} />
      <div><Button variant="secondary" size="sm" disabled={disabled || !ok} onClick={() => { onAdd(messages ?? 0, ids); setIds([]); }}>{TEXT.add}</Button></div>
    </div>
  );
}

/** Roles with their number of extra entries. */
function ExtraEntries({ value, onChange, roles, disabled, t }: { value: GiveawayOptions['extraEntries']; onChange: (v: GiveawayOptions['extraEntries']) => void; roles: Choice[] | null; disabled?: boolean; t: Dict['dash'] }) {
  const [roleId, setRoleId] = useState<string | null>(null);
  const [entries, setEntries] = useState<number | null>(2);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-2">
        {value.map((e) => (
          <li key={e.roleId} className="flex items-center gap-1 rounded-full border border-edge bg-raised py-1 pl-3 pr-1 text-step--1">
            {roles?.find((r) => r.value === e.roleId)?.label ?? e.roleId} ×{e.entries}
            <button type="button" disabled={disabled} aria-label={TEXT.remove} onClick={() => onChange(value.filter((x) => x.roleId !== e.roleId))} className="h-6 w-6 rounded-full text-muted hover:bg-surface hover:text-ink">×</button>
          </li>
        ))}
      </ul>
      <Row cols={3}>
        <IdSelect label={TEXT.role} value={roleId} onChange={setRoleId} choices={roles} none="—" disabled={disabled} t={t} />
        <NumField label={TEXT.entries} value={entries} onChange={setEntries} min={1} max={GIVEAWAY_LIMITS.extraEntriesMax} disabled={disabled} />
        <div className="flex items-end"><Button variant="secondary" size="sm" disabled={disabled || !roleId || !entries || value.length >= GIVEAWAY_LIMITS.extraEntryRolesMax} onClick={() => { if (roleId && entries) { onChange([...value.filter((x) => x.roleId !== roleId), { roleId, entries }]); setRoleId(null); } }}>{TEXT.add}</Button></div>
      </Row>
    </div>
  );
}
