// @vitest-environment node
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataTable, Sidebar } from '@/components/ui/nav';
import { EmptyState } from '@/components/ui/primitives';
import { PageHeader, SettingsGroup, SettingsRow, StatCard, StatusBadge } from './ui';
import { iconFor } from './module-icons';
import { PAGES } from '@/lib/dashboard/registry';

const h = createElement;

describe('dashboard presentation components (server render)', () => {
  it('DataTable renders a real table for desktop and labelled cards for phones, from the same rows', () => {
    const html = renderToString(h(DataTable<{ id: string; userId: string }>, {
      caption: 'Sanctions', rowKey: (r) => r.id, rows: [{ id: 'a', userId: '400000000000010000' }],
      columns: [{ key: 'userId', header: 'Member', render: (r) => r.userId, mono: true }],
    }));
    expect(html).toContain('<table');
    expect(html).toContain('<caption class="sr-only">Sanctions</caption>');
    expect(html).toContain('<dl');
    expect(html).toContain('<dt class="font-semibold text-muted">Member</dt>');
    expect(html.match(/400000000000010000/g)).toHaveLength(2); // once per presentation
    expect(html).toContain('hidden overflow-x-auto'); // the table is hidden below xl
    expect(html).toContain('xl:hidden'); // the cards are hidden from xl up
  });

  it('DataTable shows the empty node instead of an empty table', () => {
    expect(renderToString(h(DataTable<{ id: string }>, { caption: 'x', rowKey: (r) => r.id, rows: [], columns: [], empty: h('p', null, 'Nothing here') }))).toBe('<p>Nothing here</p>');
  });

  it('Sidebar marks only the current page, folds other collapsible groups, and keeps folded links out of reach', () => {
    const html = renderToString(h(Sidebar, {
      label: 'Server dashboard', activeHref: '/b/en/dashboard/1/m/xp',
      groups: [
        { title: 'Dashboard', items: [{ href: '/b/en/dashboard/1', label: 'Overview' }] },
        { title: 'Protection', collapsible: true, items: [{ href: '/b/en/dashboard/1/m/antiraid', label: 'Anti-raid' }] },
        { title: 'Fun', collapsible: true, items: [{ href: '/b/en/dashboard/1/m/xp', label: 'XP' }] },
      ],
    }));
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-expanded="false"[^>]*>(?:(?!<\/button>).)*Protection/s);
    expect(html).toMatch(/aria-expanded="true"[^>]*>(?:(?!<\/button>).)*Fun/s);
    expect(html).toContain('inert=""'); // the folded group is not focusable or readable
  });

  it('StatusBadge, StatCard, PageHeader, SettingsGroup and EmptyState carry their text', () => {
    const html = renderToString(h('div', null,
      h(StatusBadge, { status: 'locked', children: 'Owner only' }), h(StatusBadge, { status: 'on', children: 'On' }),
      h(StatCard, { label: 'Modules on', value: '3', hint: 'of 9' }),
      h(PageHeader, { title: 'Overview', eyebrow: 'Protection', description: 'Intro' }),
      h(SettingsGroup, { title: 'Group', id: 'g', children: h(SettingsRow, { label: 'Row', description: 'Help' }) }),
      h(EmptyState, { icon: true, title: 'Empty', body: '' })));
    for (const text of ['Owner only', 'On', 'Modules on', 'Overview', 'Protection', 'Intro', 'Group', 'Row', 'Help', 'Empty']) expect(html).toContain(text);
    expect(html).toContain('<h1'); // exactly the page title is the level-one heading
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it('every dashboard page has its own icon', () => {
    for (const p of PAGES) expect(iconFor(p.id), p.id).not.toBe(iconFor('does-not-exist'));
  });
});
