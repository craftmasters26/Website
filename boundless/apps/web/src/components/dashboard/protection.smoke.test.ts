// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { normalizeGuardSettings, normalizeHeatConfig } from '@boundless/shared';
import { en } from '@/lib/i18n/en';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));
import { ToastProvider } from '@/components/ui/overlay';
import { AutoModSettings } from './AutoModSettings';
import { AntiNukeSettings } from './AntiNukeSettings';

const t = en.dash;
describe('protection pages render', () => {
  it('AutoMod page shows every section', () => {
    const html = renderToString(createElement(ToastProvider, null, createElement(AutoModSettings, { guildId: '1', csrf: 'x', userId: '2', t, enabled: true, antispamEnabled: true, antiwebhookEnabled: false, protectedLocked: false, config: normalizeHeatConfig({ mode: 'heat' }), locked: false })));
    for (const s of ['General Settings', 'Auto Timeouts', 'Heat Settings', 'Mentions Lockdown', 'Joinraid Lockdown', 'Regular Message', 'Similar Message', 'Inactive Channel', 'Heat Degradation']) expect(html).toContain(s);
  });
  it('Anti-nuke page shows every card', () => {
    const html = renderToString(createElement(ToastProvider, null, createElement(AntiNukeSettings, { guildId: '1', csrf: 'x', userId: '2', t, enabled: true, locked: false, config: normalizeGuardSettings({}) })));
    for (const s of ['Auto Quarantine', 'Kicks &amp; Bans', 'Role Creations', 'Channel Deletions', 'Webhook Creations', 'Webhook Deletions', 'Quarantine Whitelist', 'vanity url']) expect(html).toContain(s);
  });
});
