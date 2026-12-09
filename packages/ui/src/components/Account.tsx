import { programLead } from '@ap/shared';
import { Avatar, Icon, MenuButton, type MenuEntry } from '../design/index.ts';
import type { View } from '../lib/program.ts';

/** Who is at this screen, as honestly as the UI can say: it has no names. */
export function accessWords(v: View): string {
  return v.access === 'owner' ? 'Signed in on this browser'
    : v.access === 'recorded' ? 'Reading a recorded run'
    : v.access === 'signed-out' ? 'Not signed in'
    : 'Checking…';
}

/**
 * The owner's own control, at the foot of the sidebar: who is signed in, and a
 * menu of what belongs to the owner rather than to the program's work:
 * Settings, and the owner's other way in to the program lead, its Remote
 * Control session at claude.ai.
 */
export function Account({ v }: { v: View }) {
  const lead = programLead(v.state);
  const entries: MenuEntry[] = [
    { kind: 'link', label: 'Settings', href: '#/settings', icon: 'settings' },
    ...(lead?.url && v.access === 'owner'
      ? [{ kind: 'link' as const, label: 'Lead in Remote Control', href: lead.url, icon: 'chat' as const, external: true }]
      : []),
  ];
  const who = accessWords(v);
  return (
    <MenuButton
      triggerClass="account"
      label="Account"
      entries={entries}
      head={<>
        <span class="t-strong">Owner{v.state.settings ? ` of ${v.state.settings.name}` : ''}</span>
        <span class="t-meta">{who}</span>
      </>}
      trigger={<>
        <Avatar />
        <span class="account__who">
          <span class="account__name">Owner</span>
          <span class="account__sub">{who}</span>
        </span>
        <Icon name="chevronUpDown" size="sm" />
      </>}
    />
  );
}
