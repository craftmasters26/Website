import { z } from 'zod';
import { moduleSchemas, snowflake, type ModuleSchemaRegistry } from './config';
import { NUKE_ACTIONS, NUKE_PRESETS, THRESHOLD_LIMITS } from './antinuke';
import { PUNISHMENTS } from './antinukeResponse';
import { GUARD_LIMITS, NUKE_LIMIT_GROUPS, DEFAULT_NUKE_LIMITS, DEFAULT_QUARANTINE } from './antinukeGuard';
import { AUTOMOD_MODES, DEFAULT_AUTO_TIMEOUTS, DEFAULT_HEAT_SETTINGS, DEFAULT_AUTO_LOCKDOWN, HEAT_LIMITS, defaultHeatFilters } from './heat';
import { BACKUP_LIMITS } from './backup';
import { BOTQ_LIMITS, DEFAULT_BOTQ_SETTINGS } from './botquarantine';
import { DEFAULT_IMPERSONATION_SETTINGS, IMPERSONATION_ACTIONS, IMPERSONATION_ACT_ON, IMPERSONATION_LIMITS } from './antiimpersonation';
import { DEFAULT_STAFFGUARD_SETTINGS, STAFFGUARD_LIMITS } from './staffguard';
import { DEFAULT_VERIFICATION_SETTINGS, REVERIFY_SOURCES, VERIFICATION_LIMITS, VERIFICATION_MODES } from './verification';
import { AUTOMOD_LIMITS, DEFAULT_AUTOMOD_SETTINGS, LADDER_ACTIONS, RULE_ACTIONS, RULE_ID_PATTERN } from './automod';
import { DEFAULT_MODERATION_SETTINGS, MOD_LIMITS } from './moderation';
import { LOG_CATEGORIES, LOG_EVENT_KINDS, LOG_LIMITS } from './eventlog';
import { isTimeZone, AUTOMATION_ACTIONS, AUTOMATION_CONDITIONS, AUTOMATION_ID_PATTERN, AUTOMATION_LIMITS, AUTOMATION_TRIGGERS, validateAutomation } from './automations';
import { CC_LIMITS, CC_NAME_PATTERN, CC_TYPES, validateCustomCommand } from './customcommands';
import { DEFAULT_NETWORK_SETTINGS } from './network';
import { PANEL_ID_PATTERN, RR_LIMITS, RR_MODES, RR_TYPES, validatePanel } from './reactionroles';
import { DEFAULT_WELCOME_SETTINGS, WELCOME_LIMITS, WELCOME_TYPES, validateWelcomeMessage } from './welcome';
import { DEFAULT_INVITE_SETTINGS, INVITE_LIMITS, validateRewards } from './invites';
import { DEFAULT_NAME_TEMPLATE, DEFAULT_TICKET_SETTINGS, TICKET_ID_PATTERN, TICKET_LIMITS, TICKET_STYLES, validateTicketPanel } from './tickets';
import { DEFAULT_POLL_SETTINGS, POLL_LIMITS } from './polls';
import { DEFAULT_EMBED_COLOR, parseColor } from './embeds';
import { DEFAULT_SEARCH_SETTINGS, SEARCH_TYPES } from './search';
import { TEMP_CHANNEL_LIMITS, DEFAULT_TEMP_TEMPLATE, TEMP_GENERATOR_ID, validateTempTemplate } from './tempchannels';
import { TIMED_ID, TIMED_LIMITS, TIMED_STYLES, validTimedSchedule, validateTimedContent, type TimedSchedule } from './timed';
import { BASIC_COUNTER_KINDS, COUNTER_FORMATS, COUNTER_LIMITS, SOCIAL_COUNTER_PROVIDERS, validateTemplate } from './counters';
import { LIMITS } from './limits';
import { XpConfigSchema } from './xp';
import { ServerStatsConfigSchema } from './serverstats';
import { BirthdaysConfigSchema } from './birthdays';
import { EconomyConfigSchema } from './economy';
import { GiveawaysConfigSchema } from './giveaways';
import { AchievementsConfigSchema } from './achievements';
import { StarboardConfigSchema } from './starboard';
import { SuggestionsConfigSchema } from './suggestions';
import { AutoconfigConfigSchema } from './autoconfig';
import { DEFAULT_RAID_SETTINGS, LOCKDOWN_VERIFICATION_LEVELS, RAID_LIMITS, RAID_PRESETS, YOUNG_ACTIONS, YOUNG_MODES } from './antiraid';

export const DEFAULT_PREFIX = '!';
/** 1 to 5 characters, no whitespace, nothing that would break markdown or mentions in replies. */
export const PREFIX_PATTERN = /^[^\s`@#\\/]{1,5}$/u;

export const PrefixConfigSchema = z.object({
  prefix: z.string().regex(PREFIX_PATTERN, 'must be 1 to 5 characters with no spaces, backticks, @, #, / or \\').default(DEFAULT_PREFIX),
});
export type PrefixConfig = z.infer<typeof PrefixConfigSchema>;

export const NICKNAME_MAX = 32;
export const BIO_MAX = 190;

/** What the personalizer has set for this server. The images themselves live on Discord; we only remember that they are set. */
export const PersonalizerConfigSchema = z.object({
  nickname: z.string().min(1).max(NICKNAME_MAX).nullable().default(null),
  bio: z.string().min(1).max(BIO_MAX).nullable().default(null),
  avatarSet: z.boolean().default(false),
  bannerSet: z.boolean().default(false),
});
export type PersonalizerConfig = z.infer<typeof PersonalizerConfigSchema>;

const ThresholdOverrideSchema = z
  .object({
    enabled: z.boolean().optional(),
    count: z.number().int().min(1).max(THRESHOLD_LIMITS.countMax).optional(),
    windowSec: z.number().int().min(1).max(THRESHOLD_LIMITS.windowMaxSec).optional(),
  })
  .strict();

const nukeLimitSchema = (g: (typeof NUKE_LIMIT_GROUPS)[number]) =>
  z
    .object({
      enabled: z.boolean().default(DEFAULT_NUKE_LIMITS[g].enabled),
      minuteLimit: z.number().int().min(1).max(GUARD_LIMITS.minuteMax).default(DEFAULT_NUKE_LIMITS[g].minuteLimit),
      hourLimit: z.number().int().min(1).max(GUARD_LIMITS.hourMax).default(DEFAULT_NUKE_LIMITS[g].hourLimit),
      heat: z.number().int().min(0).max(GUARD_LIMITS.heatMax).default(DEFAULT_NUKE_LIMITS[g].heat),
    })
    .default({});

/** Anti-nuke settings: a preset plus optional per-action overrides of count, window and on/off. */
export const AntiNukeConfigSchema = z.object({
  preset: z.enum(NUKE_PRESETS).default('balanced'),
  overrides: z.record(z.enum(NUKE_ACTIONS), ThresholdOverrideSchema).default({}),
  /** What happens to the attacker. Ban falls back to kick when the bot cannot ban. */
  punishment: z.enum(PUNISHMENTS).default('ban'),
  /** Undo the attacker's recent changes where possible. */
  revert: z.boolean().default(true),
  /** Start the restore job from the latest backup. */
  restore: z.boolean().default(true),
  /** Per-event limits per minute and per hour, with the heat each action adds (the dashboard's cards). */
  limits: z
    .object({
      kicksBans: nukeLimitSchema('kicksBans'),
      roleCreations: nukeLimitSchema('roleCreations'),
      roleDeletions: nukeLimitSchema('roleDeletions'),
      channelCreations: nukeLimitSchema('channelCreations'),
      channelDeletions: nukeLimitSchema('channelDeletions'),
      webhookCreations: nukeLimitSchema('webhookCreations'),
      webhookDeletions: nukeLimitSchema('webhookDeletions'),
    })
    .default({}),
  /** A member prune counts as many kicks. */
  detectPrunes: z.boolean().default(true),
  /** Whoever changes the vanity URL is punished. */
  guardVanity: z.boolean().default(false),
  quarantine: z
    .object({
      enabled: z.boolean().default(DEFAULT_QUARANTINE.enabled),
      strictMode: z.boolean().default(DEFAULT_QUARANTINE.strictMode),
      strictMemberRole: z.boolean().default(DEFAULT_QUARANTINE.strictMemberRole),
      monitorPublicRoles: z.boolean().default(DEFAULT_QUARANTINE.monitorPublicRoles),
      monitorChannelPermissions: z.boolean().default(DEFAULT_QUARANTINE.monitorChannelPermissions),
      whitelistUserIds: z.array(snowflake).max(GUARD_LIMITS.whitelistMax).default([]),
    })
    .default({}),
});
export type AntiNukeConfig = z.infer<typeof AntiNukeConfigSchema>;

/** Backup settings. Messages are opt-in: nothing is stored from any channel until the owner picks channels. */
export const BackupsConfigSchema = z.object({
  /** Automatic snapshots. Manual and pre-change snapshots work either way. */
  auto: z.boolean().default(true),
  intervalMin: z.number().int().min(BACKUP_LIMITS.minIntervalMin).max(BACKUP_LIMITS.maxIntervalMin).default(BACKUP_LIMITS.defaultIntervalMin),
  /** Channels whose latest messages are saved with each backup (stored text: see the privacy note in docs). */
  messageChannels: z.array(snowflake).max(BACKUP_LIMITS.maxMessageChannels).default([]),
  messagesPerChannel: z.number().int().min(1).max(BACKUP_LIMITS.maxMessagesPerChannel).default(BACKUP_LIMITS.defaultMessagesPerChannel),
  includeAssignments: z.boolean().default(true),
  /** Take a snapshot right before a risky change the bot makes itself (a restore). */
  beforeRisky: z.boolean().default(true),
});
export type BackupsConfig = z.infer<typeof BackupsConfigSchema>;


const RD = DEFAULT_RAID_SETTINGS;
/** Anti-raid settings (Phase 3 item 1): join-wave thresholds, what a lockdown does, young-account handling, coordinated-join detection. */
export const AntiRaidConfigSchema = z.object({
  preset: z.enum(RAID_PRESETS).default(RD.preset),
  /** Overrides of the preset: this many joins ... */
  joinCount: z.number().int().min(2).max(RAID_LIMITS.joinCountMax).nullable().default(null),
  /** ... inside this many seconds. */
  joinWindowSec: z.number().int().min(1).max(RAID_LIMITS.joinWindowMaxSec).nullable().default(null),
  lockdown: z
    .object({
      raiseVerification: z.boolean().default(RD.lockdown.raiseVerification),
      verificationLevel: z.enum(LOCKDOWN_VERIFICATION_LEVELS).default(RD.lockdown.verificationLevel),
      pauseInvites: z.boolean().default(RD.lockdown.pauseInvites),
      restrictEveryone: z.boolean().default(RD.lockdown.restrictEveryone),
      timeoutNewMembers: z.boolean().default(RD.lockdown.timeoutNewMembers),
      timeoutMinutes: z.number().int().min(1).max(RAID_LIMITS.timeoutMinMax).default(RD.lockdown.timeoutMinutes),
      cooldownMin: z.number().int().min(RAID_LIMITS.cooldownMinMin).max(RAID_LIMITS.cooldownMaxMin).default(RD.lockdown.cooldownMin),
      maxMinutes: z.number().int().min(15).max(RAID_LIMITS.maxLockdownMinMax).default(RD.lockdown.maxMinutes),
    })
    .default({}),
  youngAccounts: z
    .object({
      mode: z.enum(YOUNG_MODES).default(RD.youngAccounts.mode),
      action: z.enum(YOUNG_ACTIONS).default(RD.youngAccounts.action),
      minAgeHours: z.number().int().min(1).max(RAID_LIMITS.youngAgeMaxHours).default(RD.youngAccounts.minAgeHours),
    })
    .default({}),
  coordinated: z
    .object({
      enabled: z.boolean().default(RD.coordinated.enabled),
      minMembers: z.number().int().min(RAID_LIMITS.coordinatedMinMembers.min).max(RAID_LIMITS.coordinatedMinMembers.max).default(RD.coordinated.minMembers),
      windowSec: z.number().int().min(RAID_LIMITS.coordinatedWindowSec.min).max(RAID_LIMITS.coordinatedWindowSec.max).default(RD.coordinated.windowSec),
    })
    .default({}),
});
export type AntiRaidConfig = z.infer<typeof AntiRaidConfigSchema>;

/** Bot quarantine settings (Phase 3 item 2). The module's on/off switch is the ModuleState toggle; protected, so only the owner or a security role may change it. */
export const BotQuarantineConfigSchema = z.object({
  /** DM the owner with the Approve and Kick buttons. When off, or when the DM fails, the buttons go to the log channel (still owner-only). */
  dmOwner: z.boolean().default(DEFAULT_BOTQ_SETTINGS.dmOwner),
  /** Bots waiting for a decision at once. Beyond this the extra bots are kicked: that many at the same time is a flood. */
  maxPending: z.number().int().min(1).max(BOTQ_LIMITS.maxPendingMax).default(DEFAULT_BOTQ_SETTINGS.maxPending),
});
export type BotQuarantineConfig = z.infer<typeof BotQuarantineConfigSchema>;

const SG = DEFAULT_STAFFGUARD_SETTINGS;
/** Staff guard settings (Phase 3 item 3). Sensitive roles given to risky accounts are taken back and reported. */
export const StaffGuardConfigSchema = z.object({
  /** Roles that are always sensitive, whatever permissions they hold. */
  sensitiveRoleIds: z.array(snowflake).max(STAFFGUARD_LIMITS.sensitiveRolesMax).default(SG.sensitiveRoleIds),
  /** Also treat any role with a staff or dangerous permission as sensitive. */
  autoDetect: z.boolean().default(SG.autoDetect),
  minAccountAgeDays: z.number().int().min(0).max(STAFFGUARD_LIMITS.accountAgeDaysMax).default(SG.minAccountAgeDays),
  minMemberAgeHours: z.number().int().min(0).max(STAFFGUARD_LIMITS.memberAgeHoursMax).default(SG.minMemberAgeHours),
  checkFlagged: z.boolean().default(SG.checkFlagged),
  notifyOwner: z.boolean().default(SG.notifyOwner),
  /** Members who may receive sensitive roles whatever their age. */
  exemptUserIds: z.array(snowflake).max(STAFFGUARD_LIMITS.exemptUsersMax).default(SG.exemptUserIds),
});
export type StaffGuardConfig = z.infer<typeof StaffGuardConfigSchema>;

const IM = DEFAULT_IMPERSONATION_SETTINGS;
/** Anti-impersonation settings (Phase 3 item 4). A copy of a staff member's name or picture is reported, and optionally renamed or kicked. */
export const AntiImpersonationConfigSchema = z.object({
  action: z.enum(IMPERSONATION_ACTIONS).default(IM.action),
  actOn: z.enum(IMPERSONATION_ACT_ON).default(IM.actOn),
  checkAvatars: z.boolean().default(IM.checkAvatars),
  staffRoleIds: z.array(snowflake).max(IMPERSONATION_LIMITS.staffRolesMax).default(IM.staffRoleIds),
  ignoredUserIds: z.array(snowflake).max(IMPERSONATION_LIMITS.ignoredUsersMax).default(IM.ignoredUserIds),
  scanMaxMembers: z.number().int().min(IMPERSONATION_LIMITS.scanMembersMin).max(IMPERSONATION_LIMITS.scanMembersMax).default(IM.scanMaxMembers),
});
export type AntiImpersonationConfig = z.infer<typeof AntiImpersonationConfigSchema>;

const VF = DEFAULT_VERIFICATION_SETTINGS;
/** Member verification settings (Phase 3 item 5). The module's on/off switch is the ModuleState toggle; `/verification setup` fills in the rest. */
export const VerificationConfigSchema = z.object({
  mode: z.enum(VERIFICATION_MODES).default(VF.mode),
  channelId: snowflake.nullable().default(null),
  panelMessageId: snowflake.nullable().default(null),
  unverifiedRoleId: snowflake.nullable().default(null),
  verifiedRoleId: snowflake.nullable().default(null),
  maxAttempts: z.number().int().min(VERIFICATION_LIMITS.attemptsMin).max(VERIFICATION_LIMITS.attemptsMax).default(VF.maxAttempts),
  codeLength: z.number().int().min(VERIFICATION_LIMITS.codeLengthMin).max(VERIFICATION_LIMITS.codeLengthMax).default(VF.codeLength),
  codeTtlSec: z.number().int().min(VERIFICATION_LIMITS.codeTtlMinSec).max(VERIFICATION_LIMITS.codeTtlMaxSec).default(VF.codeTtlSec),
  timeoutMinutes: z.number().int().min(0).max(VERIFICATION_LIMITS.timeoutMaxMin).default(VF.timeoutMinutes),
  kickOnFailure: z.boolean().default(VF.kickOnFailure),
  kickOnTimeout: z.boolean().default(VF.kickOnTimeout),
  reverifyOn: z.array(z.enum(REVERIFY_SOURCES)).max(REVERIFY_SOURCES.length).default([]),
});
export type VerificationConfig = z.infer<typeof VerificationConfigSchema>;

const FilterActionSchema = z.enum(LADDER_ACTIONS);
const durationMinutes = z.number().int().min(0).max(HEAT_LIMITS.durationMaxMinutes).default(0);
const heatAmount = (d: number) => z.number().min(0).max(HEAT_LIMITS.heatPerHitMax).default(d);
const heatFilterSchema = (enabled: boolean, heat: number) =>
  z.object({ enabled: z.boolean().default(enabled), heat: heatAmount(heat), action: FilterActionSchema.default('timeout'), durationMinutes }).default({});
const kindSchema = (heat: number) => z.object({ enabled: z.boolean().default(true), heat: heatAmount(heat) }).default({});
const HF = defaultHeatFilters();

const HeatSettingsSchema = z.object({
  maxHeat: z.number().int().min(HEAT_LIMITS.maxHeatMin).max(HEAT_LIMITS.maxHeatMax).default(DEFAULT_HEAT_SETTINGS.maxHeat),
  degradationPerSec: z.number().min(0).max(HEAT_LIMITS.degradationMax).default(DEFAULT_HEAT_SETTINGS.degradationPerSec),
  resetAfterPunishment: z.boolean().default(DEFAULT_HEAT_SETTINGS.resetAfterPunishment),
});
const AutoTimeoutsSchema = z.object({
  enabled: z.boolean().default(DEFAULT_AUTO_TIMEOUTS.enabled),
  regularMinutes: z.number().int().min(1).max(HEAT_LIMITS.durationMaxMinutes).default(DEFAULT_AUTO_TIMEOUTS.regularMinutes),
  capMinutes: z.number().int().min(1).max(HEAT_LIMITS.durationMaxMinutes).default(DEFAULT_AUTO_TIMEOUTS.capMinutes),
  multiply: z.boolean().default(DEFAULT_AUTO_TIMEOUTS.multiply),
  multiplierPercent: z.number().int().min(HEAT_LIMITS.multiplierMinPercent).max(HEAT_LIMITS.multiplierMaxPercent).default(DEFAULT_AUTO_TIMEOUTS.multiplierPercent),
});
const AutoLockdownSchema = z.object({
  enabled: z.boolean().default(DEFAULT_AUTO_LOCKDOWN.enabled),
  mentions: z
    .object({
      enabled: z.boolean().default(DEFAULT_AUTO_LOCKDOWN.mentions.enabled),
      count: z.number().int().min(2).max(HEAT_LIMITS.lockdownMentionsMax).default(DEFAULT_AUTO_LOCKDOWN.mentions.count),
      windowSec: z.number().int().min(1).max(HEAT_LIMITS.lockdownWindowMaxSec).default(DEFAULT_AUTO_LOCKDOWN.mentions.windowSec),
    })
    .default({}),
});
const punishmentFields = { action: FilterActionSchema.default('timeout'), durationMinutes };
const HeatFiltersSchema = z.object({
  regularMessage: heatFilterSchema(HF.regularMessage.enabled, HF.regularMessage.heat),
  similarMessage: z
    .object({ enabled: z.boolean().default(HF.similarMessage.enabled), heat: heatAmount(HF.similarMessage.heat), ratio: z.number().min(0.1).max(1).default(HF.similarMessage.ratio), ...punishmentFields })
    .default({}),
  emojis: heatFilterSchema(HF.emojis.enabled, HF.emojis.heat),
  newLines: heatFilterSchema(HF.newLines.enabled, HF.newLines.heat),
  zalgo: heatFilterSchema(HF.zalgo.enabled, HF.zalgo.heat),
  characters: z
    .object({ enabled: z.boolean().default(HF.characters.enabled), lowerHeat: z.number().min(0).max(100).default(HF.characters.lowerHeat), upperHeat: z.number().min(0).max(100).default(HF.characters.upperHeat), ...punishmentFields })
    .default({}),
  suspicion: heatFilterSchema(HF.suspicion.enabled, HF.suspicion.heat),
  inactiveChannel: z
    .object({ enabled: z.boolean().default(HF.inactiveChannel.enabled), heat: heatAmount(HF.inactiveChannel.heat), inactiveMessages: z.number().int().min(1).max(HEAT_LIMITS.inactiveMessagesMax).default(HF.inactiveChannel.inactiveMessages), ...punishmentFields })
    .default({}),
  mentions: z
    .object({
      enabled: z.boolean().default(HF.mentions.enabled),
      hourCap: z.number().int().min(1).max(HEAT_LIMITS.hourCapMax).default(HF.mentions.hourCap),
      user: kindSchema(HF.mentions.user.heat),
      role: kindSchema(HF.mentions.role.heat),
      everyone: kindSchema(HF.mentions.everyone.heat),
      ...punishmentFields,
    })
    .default({}),
  attachments: z
    .object({
      enabled: z.boolean().default(HF.attachments.enabled),
      embeds: kindSchema(HF.attachments.embeds.heat),
      images: kindSchema(HF.attachments.images.heat),
      files: kindSchema(HF.attachments.files.heat),
      links: kindSchema(HF.attachments.links.heat),
      stickers: kindSchema(HF.attachments.stickers.heat),
      ...punishmentFields,
    })
    .default({}),
  inviteLinks: heatFilterSchema(HF.inviteLinks.enabled, HF.inviteLinks.heat),
  maliciousLinks: z
    .object({ badWebsites: z.boolean().default(HF.maliciousLinks.badWebsites), scamLinks: z.boolean().default(HF.maliciousLinks.scamLinks), heat: heatAmount(HF.maliciousLinks.heat), ...punishmentFields })
    .default({}),
  nsfwLinks: z
    .object({ detect: z.boolean().default(HF.nsfwLinks.detect), crawlShorteners: z.boolean().default(HF.nsfwLinks.crawlShorteners), heat: heatAmount(HF.nsfwLinks.heat), ...punishmentFields })
    .default({}),
});

const AM = DEFAULT_AUTOMOD_SETTINGS;
const StoredRuleSchema = z
  .object({
    enabled: z.boolean().optional(),
    action: z.enum(RULE_ACTIONS).optional(),
    timeoutMinutes: z.number().int().min(1).max(AUTOMOD_LIMITS.timeoutMaxMinutes).optional(),
    deleteMessage: z.boolean().optional(),
    strikeWeight: z.number().int().min(1).max(AUTOMOD_LIMITS.strikeWeightMax).optional(),
    whitelistRoleIds: z.array(snowflake).max(AUTOMOD_LIMITS.ruleWhitelistRolesMax).optional(),
    whitelistChannelIds: z.array(snowflake).max(AUTOMOD_LIMITS.ruleWhitelistChannelsMax).optional(),
    /** Rule-specific thresholds: each rule's own schema checks them when the rule runs and when `/automod config` saves them. */
    params: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= AUTOMOD_LIMITS.paramsJsonMax, 'params are too large').optional(),
  })
  .strict();

/** AutoMod settings (Phase 4 items 3 and 4): the strike ladder with decay, exemptions, and per-rule settings. Rules add their own `params`. */
export const AutoModConfigSchema = z.object({
  decayMinutes: z.number().int().min(AUTOMOD_LIMITS.decayMinutesMin).max(AUTOMOD_LIMITS.decayMinutesMax).default(AM.decayMinutes),
  ladder: z
    .array(
      z.object({
        strikes: z.number().int().min(1).max(AUTOMOD_LIMITS.strikesMax),
        action: z.enum(LADDER_ACTIONS),
        timeoutMinutes: z.number().int().min(0).max(AUTOMOD_LIMITS.timeoutMaxMinutes).default(0),
      }),
    )
    .min(1)
    .max(AUTOMOD_LIMITS.ladderStepsMax)
    .default(AM.ladder.map((s) => ({ ...s }))),
  exemptAdministrators: z.boolean().default(AM.exemptAdministrators),
  exemptRoleIds: z.array(snowflake).max(AUTOMOD_LIMITS.exemptRolesMax).default([]),
  exemptChannelIds: z.array(snowflake).max(AUTOMOD_LIMITS.exemptChannelsMax).default([]),
  dmUser: z.boolean().default(AM.dmUser),
  logChannelId: snowflake.nullable().default(null),
  burstWindowSec: z.number().int().min(0).max(AUTOMOD_LIMITS.burstWindowSecMax).default(AM.burstWindowSec),
  /** `ladder` (strikes) or `heat` (the Heat System). The heat settings below only apply in heat mode. */
  mode: z.enum(AUTOMOD_MODES).default('ladder'),
  heat: HeatSettingsSchema.default({}),
  autoTimeouts: AutoTimeoutsSchema.default({}),
  filters: HeatFiltersSchema.default({}),
  autoLockdown: AutoLockdownSchema.default({}),
  rules: z
    .record(z.string().regex(RULE_ID_PATTERN), StoredRuleSchema)
    .refine((v) => Object.keys(v).length <= AUTOMOD_LIMITS.rulesMax, 'too many rules')
    .default({}),
});
export type AutoModConfig = z.infer<typeof AutoModConfigSchema>;

/** Moderation settings: DM the member by default, an appeal link, an own log channel (else the core one), and whether a reason is required. */
export const ModerationConfigSchema = z.object({
  dmUser: z.boolean().default(DEFAULT_MODERATION_SETTINGS.dmUser),
  appealUrl: z.string().url().max(MOD_LIMITS.appealUrlMax).startsWith('https://').nullable().default(null),
  logChannelId: snowflake.nullable().default(null),
  requireReason: z.boolean().default(DEFAULT_MODERATION_SETTINGS.requireReason),
  banDeleteDays: z.number().int().min(0).max(MOD_LIMITS.banDeleteDaysMax).default(DEFAULT_MODERATION_SETTINGS.banDeleteDays),
});
export type ModerationConfig = z.infer<typeof ModerationConfigSchema>;

const LogRouteSchema = z.object({
  enabled: z.boolean().default(true),
  /** `null` sends this category to the server's main log channel. */
  channelId: snowflake.nullable().default(null),
});

/**
 * Event log settings. Each category (the 12 groups of events and the 9 log types) can be switched off or sent to its own channel,
 * and each event can be switched off by itself (`events`; a kind that is missing is on).
 * Saving `categories` or `events` replaces the whole map, so writers read it first and send the full map back.
 */
export const LoggingConfigSchema = z.object({
  categories: z.record(z.enum(LOG_CATEGORIES), LogRouteSchema).default({}),
  events: z.record(z.enum(LOG_EVENT_KINDS), z.boolean()).default({}),
  ignoredChannelIds: z.array(snowflake).max(LOG_LIMITS.ignoredChannelsMax).default([]),
  ignoredRoleIds: z.array(snowflake).max(LOG_LIMITS.ignoredRolesMax).default([]),
  ignoreBots: z.boolean().default(false),
});
export type LoggingConfig = z.infer<typeof LoggingConfigSchema>;


const AutomationRowSchema = z
  .object({
    id: z.string().regex(AUTOMATION_ID_PATTERN),
    name: z.string().min(1).max(AUTOMATION_LIMITS.nameMax),
    enabled: z.boolean().default(true),
    /** The parts below are checked in depth by `validateAutomation` (it knows which action fits which trigger). */
    trigger: z.object({ type: z.enum(AUTOMATION_TRIGGERS) }).passthrough(),
    conditions: z.array(z.object({ type: z.enum(AUTOMATION_CONDITIONS) }).passthrough()).max(AUTOMATION_LIMITS.conditionsMax).default([]),
    actions: z.array(z.object({ type: z.enum(AUTOMATION_ACTIONS) }).passthrough()).max(AUTOMATION_LIMITS.actionsMax).default([]),
    cooldownSec: z.number().int().min(0).max(AUTOMATION_LIMITS.cooldownMaxSec).default(AUTOMATION_LIMITS.defaultCooldownSec),
    createdBy: snowflake.nullable().default(null),
    createdAt: z.number().int().min(0).default(0),
  })
  .refine((a) => validateAutomation(a as unknown as Parameters<typeof validateAutomation>[0]).length === 0, 'automation is not valid');

/**
 * Automations settings (Phase 5 item 3). The list is capped by the fair-use limit. Saving `automations` replaces the whole list,
 * so writers read it first and send all of it back (same rule as the event log's categories).
 */
export const AutomationsConfigSchema = z.object({
  automations: z.array(AutomationRowSchema).max(LIMITS.automations).default([]),
});
export type AutomationsConfig = z.infer<typeof AutomationsConfigSchema>;

const CustomCommandRowSchema = z
  .object({
    name: z.string().regex(CC_NAME_PATTERN),
    enabled: z.boolean().default(true),
    type: z.enum(CC_TYPES).default('text'),
    content: z.string().min(1).max(CC_LIMITS.descriptionMax),
    title: z.string().min(1).max(CC_LIMITS.titleMax).nullable().default(null),
    color: z.number().int().min(0).max(0xffffff).nullable().default(null),
    cooldownSec: z.number().int().min(0).max(CC_LIMITS.cooldownMaxSec).default(CC_LIMITS.defaultCooldownSec),
    roleIds: z.array(snowflake).max(CC_LIMITS.rolesMax).default([]),
    channelIds: z.array(snowflake).max(CC_LIMITS.channelsMax).default([]),
    createdBy: snowflake.nullable().default(null),
    createdAt: z.number().int().min(0).default(0),
  })
  .refine((c) => validateCustomCommand(c as unknown as Parameters<typeof validateCustomCommand>[0]).length === 0, 'custom command is not valid');

/**
 * Custom commands settings (Phase 5 item 4). The list is capped by the fair-use limit and names are unique.
 * Saving `commands` replaces the whole list, so writers read it first and send all of it back (same rule as automations).
 */
export const CustomCommandsConfigSchema = z.object({
  commands: z
    .array(CustomCommandRowSchema)
    .max(LIMITS.customCommands)
    .refine((list) => new Set(list.map((c) => c.name)).size === list.length, 'command names must be unique')
    .default([]),
});
export type CustomCommandsConfig = z.infer<typeof CustomCommandsConfigSchema>;

/** Network settings of ONE server (Phase 5 item 5). Which network a server belongs to is not here: it is in the database (Network, NetworkMember). */
export const NetworkConfigSchema = z.object({
  shareBans: z.boolean().default(DEFAULT_NETWORK_SETTINGS.shareBans),
  applyBans: z.boolean().default(DEFAULT_NETWORK_SETTINGS.applyBans),
  shareUnbans: z.boolean().default(DEFAULT_NETWORK_SETTINGS.shareUnbans),
  applyUnbans: z.boolean().default(DEFAULT_NETWORK_SETTINGS.applyUnbans),
  shareLogs: z.boolean().default(DEFAULT_NETWORK_SETTINGS.shareLogs),
  showLogs: z.boolean().default(DEFAULT_NETWORK_SETTINGS.showLogs),
  logChannelId: snowflake.nullable().default(null),
});
export type NetworkConfig = z.infer<typeof NetworkConfigSchema>;

const PanelRoleSchema = z.object({
  roleId: snowflake,
  emoji: z.string().min(1).max(64).nullable().default(null),
  label: z.string().min(1).max(RR_LIMITS.labelMax).nullable().default(null),
});

const ReactionPanelSchema = z
  .object({
    id: z.string().regex(PANEL_ID_PATTERN),
    enabled: z.boolean().default(true),
    type: z.enum(RR_TYPES),
    mode: z.enum(RR_MODES).default('toggle'),
    channelId: snowflake,
    messageId: snowflake.nullable().default(null),
    title: z.string().min(1).max(RR_LIMITS.titleMax).nullable().default(null),
    description: z.string().min(1).max(RR_LIMITS.descriptionMax).nullable().default(null),
    color: z.number().int().min(0).max(0xffffff).nullable().default(null),
    roles: z.array(PanelRoleSchema).max(RR_LIMITS.rolesPerPanel).default([]),
    maxRoles: z.number().int().min(1).max(RR_LIMITS.rolesPerPanel).nullable().default(null),
    requiredRoleIds: z.array(snowflake).max(RR_LIMITS.requiredRolesMax).default([]),
    createdBy: snowflake.nullable().default(null),
    createdAt: z.number().int().min(0).default(0),
  })
  .refine((p) => validatePanel(p as unknown as Parameters<typeof validatePanel>[0]).length === 0, 'reaction role panel is not valid');

/**
 * Reaction roles settings (Phase 6 item 1). The panel list is capped by the fair-use limit and ids are unique.
 * Saving `panels` replaces the whole list, so writers read it first and send all of it back (same rule as automations).
 */
export const ReactionRolesConfigSchema = z.object({
  /** Post a line to the server's roles log whenever a panel changes someone's roles. */
  log: z.boolean().default(true),
  panels: z
    .array(ReactionPanelSchema)
    .max(LIMITS.reactionRoleMessages)
    .refine((list) => new Set(list.map((p) => p.id)).size === list.length, 'panel ids must be unique')
    .default([]),
});
export type ReactionRolesConfig = z.infer<typeof ReactionRolesConfigSchema>;

const WD = DEFAULT_WELCOME_SETTINGS;
const WelcomeMessageSchema = z
  .object({
    enabled: z.boolean().default(true),
    channelId: snowflake.nullable().default(null),
    type: z.enum(WELCOME_TYPES).default('text'),
    content: z.string().min(1).max(WELCOME_LIMITS.descriptionMax).nullable().default(null),
    title: z.string().min(1).max(WELCOME_LIMITS.titleMax).nullable().default(null),
    color: z.number().int().min(0).max(0xffffff).nullable().default(null),
    card: z.boolean().default(false),
    imageUrl: z.string().max(WELCOME_LIMITS.imageUrlMax).nullable().default(null),
  })
  .refine((m) => validateWelcomeMessage(m as unknown as Parameters<typeof validateWelcomeMessage>[0]).length === 0, 'welcome message is not valid');

/** Welcome and goodbye settings (Phase 6 item 2). Saving `welcome`, `goodbye` or `dm` replaces that whole part, so writers read it first. */
export const WelcomeConfigSchema = z.object({
  welcome: WelcomeMessageSchema.default({}),
  goodbye: WelcomeMessageSchema.default({}),
  dm: z.object({ enabled: z.boolean().default(WD.dm.enabled), content: z.string().min(1).max(WELCOME_LIMITS.contentMax).nullable().default(null) }).default({}),
  autoRoleIds: z.array(snowflake).max(WELCOME_LIMITS.autoRolesMax).default([]),
  delaySec: z.number().int().min(0).max(WELCOME_LIMITS.delayMaxSec).default(WD.delaySec),
});
export type WelcomeConfig = z.infer<typeof WelcomeConfigSchema>;

const TicketEmbedSchema = z.object({
  title: z.string().min(1).max(TICKET_LIMITS.embedTitleMax).nullable().default(null),
  description: z.string().min(1).max(TICKET_LIMITS.embedDescriptionMax).nullable().default(null),
  color: z.number().int().min(0).max(0xffffff).nullable().default(null),
});
const TicketCategorySchema = z.object({
  id: z.string().regex(TICKET_ID_PATTERN),
  label: z.string().min(1).max(TICKET_LIMITS.labelMax),
  emoji: z.string().min(1).max(64).nullable().default(null),
  description: z.string().min(1).max(TICKET_LIMITS.descriptionMax).nullable().default(null),
  staffRoleIds: z.array(snowflake).max(TICKET_LIMITS.staffRolesMax).default([]),
  parentId: snowflake.nullable().default(null),
  nameTemplate: z.string().min(1).max(TICKET_LIMITS.nameTemplateMax).default(DEFAULT_NAME_TEMPLATE),
  intro: z.object({ content: z.string().min(1).max(TICKET_LIMITS.contentMax).nullable().default(null), embeds: z.array(TicketEmbedSchema).max(LIMITS.ticketIntroEmbeds).default([]) }).default({}),
});
const TicketPanelSchema = z.object({
  id: z.string().regex(TICKET_ID_PATTERN),
  enabled: z.boolean().default(true),
  style: z.enum(TICKET_STYLES).default('button'),
  channelId: snowflake,
  messageId: snowflake.nullable().default(null),
  embeds: z.array(TicketEmbedSchema).max(LIMITS.ticketPanelEmbeds).default([]),
  categories: z.array(TicketCategorySchema).max(TICKET_LIMITS.categoriesPerPanel).default([]),
  createdBy: snowflake.nullable().default(null),
  createdAt: z.number().int().min(0).default(0),
});

/**
 * Tickets (Phase 6 item 4). `maxPanelEmbeds` and `maxIntroEmbeds` are the per-server embed caps (up to Discord's 10). The schema itself
 * only enforces Discord's hard maximum; the chosen cap is enforced by `TicketsAdmin` (a panel over the cap is refused, so lowering a cap
 * means trimming first), by `normalizeTicketPanels` (an over-cap panel is ignored) and when messages are built (extra embeds are left out).
 * The top level stays a plain object because the module registry needs one. Saving `panels` replaces the whole list, so writers read it first.
 */
export const TicketsConfigSchema = z.object({
  maxPanelEmbeds: z.number().int().min(1).max(LIMITS.ticketPanelEmbeds).default(DEFAULT_TICKET_SETTINGS.maxPanelEmbeds),
  maxIntroEmbeds: z.number().int().min(1).max(LIMITS.ticketIntroEmbeds).default(DEFAULT_TICKET_SETTINGS.maxIntroEmbeds),
  staffRoleIds: z.array(snowflake).max(TICKET_LIMITS.staffRolesMax).default([]),
  logChannelId: snowflake.nullable().default(null),
  ownerCanClose: z.boolean().default(DEFAULT_TICKET_SETTINGS.ownerCanClose),
  transcripts: z.boolean().default(DEFAULT_TICKET_SETTINGS.transcripts),
  transcriptDm: z.boolean().default(DEFAULT_TICKET_SETTINGS.transcriptDm),
  keepDeletedTranscripts: z.boolean().default(DEFAULT_TICKET_SETTINGS.keepDeletedTranscripts),
  inactivityHours: z.number().int().min(0).max(TICKET_LIMITS.inactivityHoursMax).default(DEFAULT_TICKET_SETTINGS.inactivityHours),
  maxOpenPerUser: z.number().int().min(1).max(TICKET_LIMITS.openPerUserMax).default(DEFAULT_TICKET_SETTINGS.maxOpenPerUser),
  panels: z
    .array(TicketPanelSchema)
    .max(LIMITS.ticketPanels)
    .refine((list) => new Set(list.map((p) => p.id)).size === list.length, 'panel ids must be unique')
    .refine((list) => list.every((p) => validateTicketPanel(p as unknown as Parameters<typeof validateTicketPanel>[0], { maxPanelEmbeds: LIMITS.ticketPanelEmbeds, maxIntroEmbeds: LIMITS.ticketIntroEmbeds }).length === 0), 'a ticket panel is not valid')
    .default([]),
});
export type TicketsConfig = z.infer<typeof TicketsConfigSchema>;


/** Invite tracker settings (Phase 6 item 3). The counts themselves live in the database. Saving `rewards` replaces the whole list. */
export const InviteTrackerConfigSchema = z.object({
  fakeAccountDays: z.number().int().min(0).max(INVITE_LIMITS.fakeAccountDaysMax).default(DEFAULT_INVITE_SETTINGS.fakeAccountDays),
  fakeLeaveMinutes: z.number().int().min(0).max(INVITE_LIMITS.fakeLeaveMinutesMax).default(DEFAULT_INVITE_SETTINGS.fakeLeaveMinutes),
  rewards: z
    .array(z.object({ invites: z.number().int().min(1).max(100_000), roleId: snowflake }))
    .max(INVITE_LIMITS.rewardsMax)
    .refine((list) => validateRewards(list), 'reward roles must be unique')
    .default([]),
  revokeRewards: z.boolean().default(DEFAULT_INVITE_SETTINGS.revokeRewards),
});
export type InviteTrackerConfig = z.infer<typeof InviteTrackerConfigSchema>;

/** Polls (Phase 7 item 1). The polls themselves and their votes live in the database. */
export const PollsConfigSchema = z.object({
  defaultDurationHours: z.number().int().min(0).max(POLL_LIMITS.defaultDurationHoursMax).default(DEFAULT_POLL_SETTINGS.defaultDurationHours),
  announceEnd: z.boolean().default(DEFAULT_POLL_SETTINGS.announceEnd),
});
export type PollsConfig = z.infer<typeof PollsConfigSchema>;

/** Embed messages (Phase 7 item 2). Templates live in the database. */
export const EmbedsConfigSchema = z.object({
  defaultColor: z.string().refine((c) => c.trim() !== '' && parseColor(c).ok, 'must be a hex color like #5B8CFF').default(DEFAULT_EMBED_COLOR),
});
export type EmbedsConfig = z.infer<typeof EmbedsConfigSchema>;

/** "Search anything" (Phase 7 item 3). The provider and its key are set by the bot's operator in `.env`, not per server. */
export const SearchConfigSchema = z.object({
  safeSearch: z.boolean().default(DEFAULT_SEARCH_SETTINGS.safeSearch),
  defaultType: z.enum(SEARCH_TYPES).default(DEFAULT_SEARCH_SETTINGS.defaultType),
});
export type SearchConfig = z.infer<typeof SearchConfigSchema>;

const CounterBaseShape = {
  id: z.string().regex(/^[a-z0-9]{4,8}$/),
  channelId: snowflake,
  template: z.string().min(1).max(COUNTER_LIMITS.templateMax).refine((t) => validateTemplate(t).length === 0, 'must contain {count} and no other placeholder'),
  format: z.enum(COUNTER_FORMATS).default('full'),
  createdBy: snowflake,
  createdAt: z.number().int().nonnegative(),
};
const channelsUnique = (list: Array<{ channelId: string }>): boolean => new Set(list.map((c) => c.channelId)).size === list.length;

/** Basic channel stats counters (Phase 7 item 4): member, human, bot, online, boost, channel and role counts shown as channel names. */
export const StatsCountersConfigSchema = z.object({
  counters: z
    .array(z.object({ ...CounterBaseShape, kind: z.enum(BASIC_COUNTER_KINDS) }))
    .max(LIMITS.basicCounters)
    .refine(channelsUnique, 'a channel can show only one counter')
    .default([]),
});
export type StatsCountersConfig = z.infer<typeof StatsCountersConfigSchema>;

/** Social channel stats counters (Phase 7 item 5): follower and subscriber counts delivered by the social workers (Phase 8). */
export const SocialCountersConfigSchema = z.object({
  counters: z
    .array(z.object({ ...CounterBaseShape, provider: z.enum(SOCIAL_COUNTER_PROVIDERS), source: z.string().min(1).max(COUNTER_LIMITS.sourceMax) }))
    .max(LIMITS.socialCounters)
    .refine(channelsUnique, 'a channel can show only one counter')
    .default([]),
});
export type SocialCountersConfig = z.infer<typeof SocialCountersConfigSchema>;

/** Temporary channels (Phase 7 item 6): "join to create" voice channels. The live channels are kept by the bot in Redis. */
export const TempChannelsConfigSchema = z.object({
  generators: z
    .array(
      z.object({
        id: z.string().regex(TEMP_GENERATOR_ID),
        channelId: snowflake,
        categoryId: snowflake.nullable().default(null),
        template: z.string().min(1).max(TEMP_CHANNEL_LIMITS.templateMax).refine((t) => validateTempTemplate(t).length === 0, 'may only contain {user} and {count}').default(DEFAULT_TEMP_TEMPLATE),
        userLimit: z.number().int().min(0).max(TEMP_CHANNEL_LIMITS.userLimitMax).default(0),
        createdBy: snowflake,
        createdAt: z.number().int().nonnegative(),
      }),
    )
    .max(LIMITS.tempChannelGenerators)
    .refine(channelsUnique, 'a channel can be only one generator')
    .default([]),
});
export type TempChannelsConfig = z.infer<typeof TempChannelsConfigSchema>;

/** Timed messages (Phase 7 item 7): scheduled and recurring messages. The next run times live in Redis, the messages here. */
export const TimedMessagesConfigSchema = z.object({
  defaultTimezone: z.string().refine((tz) => isTimeZone(tz), 'must be a time zone like Europe/Paris').default('UTC'),
  messages: z
    .array(
      z
        .object({
          id: z.string().regex(TIMED_ID),
          channelId: snowflake,
          content: z.string().min(1).max(TIMED_LIMITS.embedDescriptionMax),
          style: z.enum(TIMED_STYLES).default('text'),
          title: z.string().max(TIMED_LIMITS.titleMax).nullable().default(null),
          schedule: z.custom<TimedSchedule>((v) => validTimedSchedule(v), 'invalid schedule'),
          timezone: z.string().refine((tz) => isTimeZone(tz), 'must be a time zone like Europe/Paris'),
          paused: z.boolean().default(false),
          roleId: snowflake.nullable().default(null),
          createdBy: snowflake,
          createdAt: z.number().int().nonnegative(),
        })
        .refine((m) => validateTimedContent(m.style, m.content, m.title).length === 0, 'the message is too long'),
    )
    .max(LIMITS.timedMessages)
    .default([]),
});
export type TimedMessagesConfig = z.infer<typeof TimedMessagesConfigSchema>;

/** Registers the schemas of every module built so far. Safe to call more than once. Each part adds its modules here. */
export function registerModuleSchemas(registry: ModuleSchemaRegistry = moduleSchemas): void {
  if (!registry.has('prefix')) registry.register('prefix', PrefixConfigSchema);
  if (!registry.has('personalizer')) registry.register('personalizer', PersonalizerConfigSchema);
  if (!registry.has('antinuke')) registry.register('antinuke', AntiNukeConfigSchema);
  if (!registry.has('backups')) registry.register('backups', BackupsConfigSchema);
  if (!registry.has('antiraid')) registry.register('antiraid', AntiRaidConfigSchema);
  if (!registry.has('botquarantine')) registry.register('botquarantine', BotQuarantineConfigSchema);
  if (!registry.has('staffguard')) registry.register('staffguard', StaffGuardConfigSchema);
  if (!registry.has('antiimpersonation')) registry.register('antiimpersonation', AntiImpersonationConfigSchema);
  if (!registry.has('verification')) registry.register('verification', VerificationConfigSchema);
  if (!registry.has('automod')) registry.register('automod', AutoModConfigSchema);
  if (!registry.has('moderation')) registry.register('moderation', ModerationConfigSchema);
  if (!registry.has('logging')) registry.register('logging', LoggingConfigSchema);
  if (!registry.has('automations')) registry.register('automations', AutomationsConfigSchema);
  if (!registry.has('customcommands')) registry.register('customcommands', CustomCommandsConfigSchema);
  if (!registry.has('network')) registry.register('network', NetworkConfigSchema);
  if (!registry.has('reactionroles')) registry.register('reactionroles', ReactionRolesConfigSchema);
  if (!registry.has('tickets')) registry.register('tickets', TicketsConfigSchema);
  if (!registry.has('welcome')) registry.register('welcome', WelcomeConfigSchema);
  if (!registry.has('invitetracker')) registry.register('invitetracker', InviteTrackerConfigSchema);
  if (!registry.has('polls')) registry.register('polls', PollsConfigSchema);
  if (!registry.has('embeds')) registry.register('embeds', EmbedsConfigSchema);
  if (!registry.has('statscounters')) registry.register('statscounters', StatsCountersConfigSchema);
  if (!registry.has('socialcounters')) registry.register('socialcounters', SocialCountersConfigSchema);
  if (!registry.has('search')) registry.register('search', SearchConfigSchema);
  if (!registry.has('tempchannels')) registry.register('tempchannels', TempChannelsConfigSchema);
  if (!registry.has('xp')) registry.register('xp', XpConfigSchema);
  if (!registry.has('birthdays')) registry.register('birthdays', BirthdaysConfigSchema);
  if (!registry.has('economy')) registry.register('economy', EconomyConfigSchema);
  if (!registry.has('giveaways')) registry.register('giveaways', GiveawaysConfigSchema);
  if (!registry.has('achievements')) registry.register('achievements', AchievementsConfigSchema);
  if (!registry.has('starboard')) registry.register('starboard', StarboardConfigSchema);
  if (!registry.has('suggestions')) registry.register('suggestions', SuggestionsConfigSchema);
  if (!registry.has('autoconfig')) registry.register('autoconfig', AutoconfigConfigSchema);
  if (!registry.has('timedmessages')) registry.register('timedmessages', TimedMessagesConfigSchema);
  if (!registry.has('serverstats')) registry.register('serverstats', ServerStatsConfigSchema);
}
