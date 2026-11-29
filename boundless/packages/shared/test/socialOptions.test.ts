import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOCIAL_OPTIONS,
  applyOptionsPatch,
  clampSocialMessage,
  matchesFilters,
  normalizeSubscriptionOptions,
  parseKeywordList,
  parseSocialRpcRequest,
  renderSocialTemplate,
  shapeMessage,
  templateIssues,
  type SocialItem,
  type SocialSubscriptionOptions,
} from '../src';

const item = (over: Partial<SocialItem> = {}): SocialItem => ({ id: '1', kind: 'post', url: 'https://x.test/1', title: 'Cats are great', text: 'about dogs too', author: 'Ann', publishedAt: 1, nsfw: false, ...over });
const opts = (over: Partial<SocialSubscriptionOptions> = {}): SocialSubscriptionOptions => ({ ...DEFAULT_SOCIAL_OPTIONS, ...over });

describe('subscription options', () => {
  it('normalizes junk to the defaults', () => {
    expect(normalizeSubscriptionOptions(null)).toEqual(DEFAULT_SOCIAL_OPTIONS);
    expect(normalizeSubscriptionOptions({ mode: 'weird', nsfw: 'x', kinds: ['nope', 'live'], pingRoleId: 'abc', template: '{bad}' })).toEqual({ ...DEFAULT_SOCIAL_OPTIONS, kinds: ['live'] });
  });

  it('keeps good stored options', () => {
    const o = normalizeSubscriptionOptions({ template: 'New: {title} {url}', mode: 'plain', pingRoleId: '123456789012345678', keywords: ['A', 'a', 'b'], nsfw: 'allow' });
    expect(o.template).toBe('New: {title} {url}');
    expect(o.keywords).toEqual(['a', 'b']);
    expect(o.pingRoleId).toBe('123456789012345678');
    expect(o.nsfw).toBe('allow');
  });

  it('checks templates', () => {
    expect(templateIssues('Hi {title}')).toEqual([]);
    expect(templateIssues('  ')).toEqual(['empty']);
    expect(templateIssues('Hi {nope}')).toEqual(['unknown_variable']);
    expect(templateIssues('x'.repeat(501))).toEqual(['too_long']);
  });

  it('parses keyword lists (lower case, no duplicates, at most 10)', () => {
    expect(parseKeywordList(' Cats, dogs,CATS ,, ')).toEqual(['cats', 'dogs']);
    expect(parseKeywordList(Array.from({ length: 20 }, (_, i) => `k${i}`).join(',')).length).toBe(10);
  });

  it('applies a patch, clears with null, and refuses a kind filter the provider can never match', () => {
    const a = applyOptionsPatch(DEFAULT_SOCIAL_OPTIONS, { template: 'x {url}', keywords: 'a,b', only: 'shorts' }, 'youtube');
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.options.kinds).toEqual(['short']);
    const b = applyOptionsPatch(a.options, { template: null, keywords: null, pingRoleId: null }, 'youtube');
    expect(b.ok && b.options.template).toBeUndefined();
    expect(b.ok && b.options.keywords).toEqual([]);
    const c = applyOptionsPatch(DEFAULT_SOCIAL_OPTIONS, { only: 'live' }, 'rss');
    expect(c).toEqual({ ok: false, issues: ['kinds_unsupported'] });
    expect(applyOptionsPatch(DEFAULT_SOCIAL_OPTIONS, { template: '{what}', pingRoleId: 'x' }, 'rss')).toEqual({ ok: false, issues: ['template_unknown_variable', 'role_invalid'] });
  });
});

describe('filters', () => {
  it('passes everything with the defaults, except NSFW (skipped by default)', () => {
    expect(matchesFilters(item(), opts())).toBe(true);
    expect(matchesFilters(item({ nsfw: true }), opts())).toBe(false);
    expect(matchesFilters(item({ nsfw: true }), opts({ nsfw: 'allow' }))).toBe(true);
    expect(matchesFilters(item({ nsfw: true }), opts({ nsfw: 'text_only' }))).toBe(true);
  });
  it('filters by kind', () => {
    expect(matchesFilters(item({ kind: 'short' }), opts({ kinds: ['live'] }))).toBe(false);
    expect(matchesFilters(item({ kind: 'live' }), opts({ kinds: ['live'] }))).toBe(true);
  });
  it('needs one keyword and no excluded word, in title, text or author', () => {
    expect(matchesFilters(item(), opts({ keywords: ['cats'] }))).toBe(true);
    expect(matchesFilters(item(), opts({ keywords: ['birds'] }))).toBe(false);
    expect(matchesFilters(item(), opts({ keywords: ['ann'] }))).toBe(true);
    expect(matchesFilters(item(), opts({ excludeKeywords: ['dogs'] }))).toBe(false);
    expect(matchesFilters(item(), opts({ keywords: ['cats'], excludeKeywords: ['birds'] }))).toBe(true);
  });
});

describe('message shaping', () => {
  const base = { content: '📰 New post from **Blog**', embed: { title: 'T', imageUrl: 'https://i.test/a.png', thumbnailUrl: 'https://i.test/b.png' } };
  const ctx = { source: 'Blog', providerLabel: 'RSS' };

  it('renders a template with variables and leaves unknown ones', () => {
    expect(renderSocialTemplate('{author} on {provider}: {title} {nope}', { title: 'Hi\nthere', url: '', author: 'Ann', source: '', provider: 'RSS', kind: 'post', text: '' })).toBe('Ann on RSS: Hi there {nope}');
  });
  it('uses the template as the first line and keeps the embed', () => {
    const m = shapeMessage(base, item(), ctx, opts({ template: 'Look: {url}' }));
    expect(m.content).toBe('Look: https://x.test/1');
    expect(m.embed?.title).toBe('T');
  });
  it('plain mode drops the embed and adds the link once', () => {
    expect(shapeMessage(base, item(), ctx, opts({ mode: 'plain' }))).toEqual({ content: '📰 New post from **Blog**\nhttps://x.test/1' });
    expect(shapeMessage({ content: 'x https://x.test/1' }, item(), ctx, opts({ mode: 'plain' })).content).toBe('x https://x.test/1');
  });
  it('text-only NSFW removes pictures, and the role ping survives clamping', () => {
    const m = shapeMessage(base, item({ nsfw: true }), ctx, opts({ nsfw: 'text_only', pingRoleId: '123456789012345678' }));
    expect(m.embed?.imageUrl).toBeUndefined();
    expect(m.embed?.thumbnailUrl).toBeUndefined();
    expect(clampSocialMessage(m).pingRoleId).toBe('123456789012345678');
  });
});

describe('rpc requests', () => {
  const g = '100000000000000001';
  it('accepts well-formed requests and refuses the rest', () => {
    expect(parseSocialRpcRequest({ op: 'list', guildId: g })).toEqual({ op: 'list', guildId: g });
    expect(parseSocialRpcRequest({ op: 'add', guildId: g, actorId: g, provider: 'rss', input: 'https://a.test/feed', channelId: g, options: 5 })?.op).toBe('add');
    expect(parseSocialRpcRequest({ op: 'add', guildId: g, actorId: g, provider: 'nope', input: 'x', channelId: g })).toBeNull();
    expect(parseSocialRpcRequest({ op: 'remove', guildId: 'abc', actorId: g, id: 'x' })).toBeNull();
    expect(parseSocialRpcRequest({ op: 'drop', guildId: g })).toBeNull();
    expect(parseSocialRpcRequest(null)).toBeNull();
  });
});
