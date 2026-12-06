/**
 * Documentation text (English). Menus, labels and search follow the visitor's language; the prose below is English only.
 * Every `/command` written in backticks is checked against the real command list by a test, so a renamed command cannot linger here.
 */
export type Block = { t: 'p'; text: string } | { t: 'h'; text: string } | { t: 'ul'; items: string[] } | { t: 'ol'; items: string[] } | { t: 'note'; text: string };
export interface Guide { slug: string; title: string; summary: string; keywords: string; body: Block[] }

export const GUIDES: readonly Guide[] = [
  {
    slug: 'getting-started', title: 'Getting started', summary: 'Add Boundless to a server and check that it is set up correctly.', keywords: 'invite add install setup permissions role order diagnostic',
    body: [
      { t: 'p', text: 'Boundless is free for every server. Setup takes a few minutes.' },
      { t: 'ol', items: [
        'Use the Add to Discord button and pick your server. You need the Manage Server permission there.',
        'Keep the permissions Boundless asks for. They are what its modules need, not Administrator.',
        'Move the Boundless role above the roles it should manage. Discord only lets a bot manage roles below its own role. This matters for anti-nuke restore, bot quarantine and reaction roles.',
        'Run `/diagnostic` in your server. It checks what is missing (permissions, role order, channels) and says how to fix it.',
        'Open the dashboard, pick your server and turn on the modules you want. The guide "Protect your server" suggests an order.',
      ] },
      { t: 'note', text: 'Type `/help` in Discord for a short tour, or browse every command in the Commands section of this documentation.' },
    ],
  },
  {
    slug: 'dashboard', title: 'How the dashboard works', summary: 'What happens when you save, what the statuses mean, and who can change what.', keywords: 'dashboard request pending applied refused lock protected owner security role unsaved',
    body: [
      { t: 'p', text: 'The website never changes your server by itself. When you save, it sends a request. The bot checks again, live, that you are allowed to make the change, then applies it or refuses it with a reason.' },
      { t: 'h', text: 'Request statuses' },
      { t: 'ul', items: ['Pending: the request is waiting for the bot.', 'Applied: the bot made the change.', 'Refused: the bot did not make the change. The reason is shown, for example a missing permission or a limit that was reached.'] },
      { t: 'h', text: 'Who can change what' },
      { t: 'p', text: 'Anyone who can manage the server can change most modules. Protected modules (anti-nuke, anti-raid, anti-spam, anti-webhook and bot quarantine) can only be changed by the server owner or by a security role that the owner assigns. For everyone else they show a lock and an explanation.' },
      { t: 'h', text: 'Unsaved changes' },
      { t: 'p', text: 'A bar appears when you have changes that are not saved. Save sends them as a request. Discard puts the page back as it was. If you leave the page with unsaved changes, the browser asks first.' },
      { t: 'p', text: 'Every change is recorded with the person who made it.' },
    ],
  },
  {
    slug: 'protect-your-server', title: 'Protect your server', summary: 'A sensible order for turning on the protection modules.', keywords: 'protection antinuke antiraid verification automod logging backup security role',
    body: [
      { t: 'p', text: 'A sensible order for a new server:' },
      { t: 'ol', items: [
        'Turn on Anti-nuke. It watches for mass deleting or changing of channels, roles and bans, and restores what was removed.',
        'Turn on Anti-raid and choose a preset (strict, balanced or light) for how many joins in ten seconds count as a wave.',
        'Turn on Verification so new members pass a button or image check first.',
        'Turn on AutoMod and pick the rules you want, then choose where it logs.',
        'Turn on Logging and choose log channels, so every action leaves a visible record.',
        'Create a backup once your roles and channels are the way you want them.',
        'Ask the owner to assign a security role to the people who should be able to change protected modules.',
      ] },
      { t: 'note', text: 'Protected modules can only be changed by the owner or a security role, so a rogue administrator cannot switch them off.' },
    ],
  },
  {
    slug: 'backups', title: 'Backups', summary: 'What a backup holds and how many Boundless keeps.', keywords: 'backup restore snapshot roles channels permissions messages',
    body: [
      { t: 'p', text: 'A backup is a snapshot of your server\'s roles, channels, permissions and recent messages. Boundless keeps up to 10 backups per server.' },
      { t: 'p', text: 'The dashboard lists your backups and edits the backup module\'s settings (Protection, Backups). Creating and restoring a backup is done from Discord with the bot\'s commands, not from the website yet.' },
      { t: 'note', text: 'Restoring puts parts of your server back to an earlier state. Do it on purpose, and only after checking what the backup contains.' },
    ],
  },
  {
    slug: 'social-alerts', title: 'Social alerts', summary: 'Post new content from other sites in a channel.', keywords: 'alerts reddit twitch youtube x rss instagram tiktok bluesky kick podcast feed',
    body: [
      { t: 'p', text: 'Social alerts post new content from other sites in a channel of your choice. Sources: Reddit, Twitch, X, YouTube, RSS, Instagram, TikTok, Bluesky, Kick and podcasts.' },
      { t: 'ol', items: [
        'Run `/alerts add` in Discord and choose the source type, the account or feed, and the channel.',
        'Make sure Boundless can send messages and embed links in that channel.',
        'Use the dashboard (Social alerts) to switch the module on or off. Each server can follow up to 50 sources per source type.',
      ] },
      { t: 'p', text: 'Sources are checked by background workers. A source that keeps failing can be paused; staff can switch it back on.' },
    ],
  },
];

export const FAQ: ReadonlyArray<{ q: string; a: string }> = [
  { q: 'Is Boundless really free?', a: 'Yes. Every feature is free for every server. There are no plans, no paywalls and no billing. Fair-use limits (for example 100 custom commands per server) only protect the service from abuse and are the same for everyone.' },
  { q: 'Which permissions does Boundless need?', a: 'Only what its modules need. The invite link does not ask for Administrator. Run `/diagnostic` to see anything that is missing for the modules you turned on.' },
  { q: 'Why does Boundless ask for Message Content and Server Members?', a: 'These are Discord intents. Message content is needed for AutoMod, text commands and XP. Server Members is needed for joins, verification and protection. Boundless stores message content only where a feature needs it: ticket transcripts, the starboard and recent-message backups.' },
  { q: 'Does the dashboard change my server directly?', a: 'No. It sends a request. The bot checks your permissions again and then applies or refuses it. Every change is recorded with who made it.' },
  { q: 'Who can turn off protection?', a: 'Only the server owner, or a security role that only the owner can assign.' },
  { q: 'I was blacklisted. What can I do?', a: 'Send an appeal from the Appeal page. A person from the team reads every appeal.' },
  { q: 'How do I report a user, a server or a bug?', a: 'Use the report form on the Support page.' },
  { q: 'Which languages are supported?', a: 'The website and the dashboard are in English, French, Spanish and German. This documentation is in English.' },
  { q: 'Where is my data kept?', a: 'Boundless stores only what its features need. The privacy policy has the details.' },
];

export const TROUBLESHOOTING: ReadonlyArray<{ problem: string; cause: string; fix: string }> = [
  { problem: 'Slash commands do not show up', cause: 'Global commands can take up to an hour to appear after the bot joins, or the bot was invited without the applications.commands scope.', fix: 'Wait a little, then add Boundless again with the Add to Discord button, which includes the right scope. Check that members may use application commands in the channel.' },
  { problem: 'Boundless says its role is too low', cause: 'Discord only lets a bot manage roles and members below its own highest role.', fix: 'In Server Settings, Roles, drag the Boundless role above the roles it must manage, then run `/diagnostic`.' },
  { problem: 'My server is not in the dashboard list', cause: 'The list shows servers where you have the Manage Server permission and Boundless is installed.', fix: 'Check your permission, add Boundless if needed, then sign out and sign in again to refresh the list.' },
  { problem: 'A change stays pending', cause: 'The bot or its internal API is not answering.', fix: 'Check the status page. If it shows a problem, the request waits in the queue; otherwise try again in a minute.' },
  { problem: 'A change was refused', cause: 'The bot checks again before it applies a change. Common reasons: a protected module, a fair-use limit that was reached, or a missing permission.', fix: 'Read the reason shown in the notice, fix it and save again.' },
  { problem: 'A module shows a lock', cause: 'Protected modules can only be changed by the server owner or a security role.', fix: 'Ask the server owner to make the change or to give you a security role.' },
  { problem: 'Social alerts do not post', cause: 'Boundless cannot send to the channel, the source was not found, or the source was paused after repeated errors.', fix: 'Check the channel permissions, add the source again with `/alerts`, and ask in the support server if a source stays paused.' },
  { problem: 'The public leaderboard says not found', cause: 'The server has not made its leaderboard public, or hid it again.', fix: 'Ask a server manager to make sure the public leaderboard is enabled.' },
];

/** One sentence per dashboard page (by page id). A test checks that every page has one. */
export const MODULE_SUMMARY: Readonly<Record<string, string>> = {
  antiraid: 'Watches for a wave of joins and can lock the server down until you lift the lockdown. Protected.',
  antinuke: 'Detects mass deleting or changing of channels, roles and bans, stops the person doing it and restores what was removed. Protected.',
  antispam: 'Stops message floods and repeated messages. Protected.',
  antiwebhook: 'Stops unwanted webhooks from being created in your server. Protected.',
  botquarantine: 'When a bot joins, notes the permissions it asked for and holds it back until it is approved. Protected.',
  verification: 'Keeps new members in an Unverified role until they pass a button or image captcha check.',
  staffguard: 'When someone gains a sensitive role, checks the account and takes the role back at once if it looks risky.',
  antiimpersonation: 'Compares members who join or change their name with your staff, reports copies in the log channel and can rename or kick them.',
  backups: 'Snapshots of roles, channels, permissions and recent messages, kept so you can restore after a mistake or an attack.',
  automod: 'Rules for spam, links, phishing, bad words, NSFW images, mentions and more, with a ladder of punishments.',
  logging: 'An event log in 13 categories. Each category can be switched off or sent to its own channel.',
  network: 'Servers owned by the same person link up to share bans and moderation logs, with the owner\'s consent.',
  automations: 'When something happens, do something: one trigger, up to 5 conditions and up to 5 actions.',
  customcommands: 'Replies your server defines itself, answered to text commands that use your server\'s prefix.',
  moderation: 'Moderation commands such as ban and kick, each gated by the matching Discord permission. On by default.',
  reactionroles: 'Panels where members pick roles with a reaction, a button or a select menu.',
  tickets: 'Members open private ticket channels from a panel message. Staff claim, annotate and close them, and transcripts can be kept.',
  welcome: 'Welcome and goodbye messages as text or embed, with variables such as the member\'s name and the member count.',
  invitetracker: 'Tracks which invite each member used and who invited them.',
  serverstats: 'Counts messages, voice time and emoji per hour and shows server, member and leaderboard pictures with b?server, b?u and b?leaderboard.',
  polls: 'Polls with 2 to 10 options. Members vote with a select menu and the bars update by themselves.',
  embeds: 'Build embed messages with a live preview, then post them.',
  search: 'A command to search from Discord. Wikipedia search needs no setup.',
  statscounters: 'Shows a server statistic, such as the member count, in a channel name.',
  socialcounters: 'Shows the followers or subscribers of accounts on other sites in a channel name.',
  tempchannels: 'A generator voice channel that gives each member who joins it a new voice channel, named from a template.',
  timedmessages: 'Messages posted on a schedule.',
  socialalerts: 'Posts new content from Reddit, Twitch, X, YouTube, RSS, Instagram, TikTok, Bluesky, Kick and podcasts in a channel.',
  birthdays: 'Birthday messages for members who share their birthday.',
  economy: 'Coins, a daily reward, work, and a shop with an inventory. Up to 100 store items per server.',
  giveaways: 'Giveaways that members enter with a button on the giveaway message.',
  achievements: 'Built-in achievements plus up to 50 custom ones, unlocked from messages, levels, invites, streaks, balance and giveaway wins.',
  starboard: 'Highlights popular messages in a channel of their own. Stores the highlighted message.',
  xp: 'XP and levels from activity, with rank cards, level roles and a public leaderboard.',
  personalizer: 'Customizes how Boundless appears and speaks in your server.',
  prefix: 'Sets the prefix for text commands in your server. The default is !.',
  leaderboard: 'A public leaderboard page for your server, with an optional vanity address and Join button.',
  suggestions: 'Collects member suggestions in a channel.',
};
