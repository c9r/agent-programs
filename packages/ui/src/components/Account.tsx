import type { OwnerAccess } from "@ap/shared";
import { AccountLabel, MenuButton, type MenuEntry } from "../design/index.ts";
import { nonEmpty } from "../design/filled.ts";

/** Who is at this screen, as honestly as the UI can say: it has no names. */
export function accessWords(access: OwnerAccess): string {
  return access === "owner" ? "Signed in on this browser" : "Not signed in";
}

/**
 * The owner's own control, at the foot of the sidebar: who is signed in, and a
 * menu of what belongs to the owner rather than to the program's work:
 * Settings, and the owner's other way in to the program lead, its Remote
 * Control session at claude.ai. An island: the menu opens and closes here.
 */
export function Account({
  program,
  access,
  leadUrl,
}: {
  program: string | null;
  access: OwnerAccess;
  leadUrl: string | null;
}) {
  const entries: MenuEntry[] = [
    { kind: "link", label: "Settings", href: "/settings", icon: "settings" },
    {
      kind: "link",
      label: "Design library",
      href: "/library",
      icon: "library",
    },
    ...(nonEmpty(leadUrl) && access === "owner"
      ? [
          {
            kind: "link" as const,
            label: "Lead in Remote Control",
            href: leadUrl,
            icon: "chat" as const,
            external: true,
          },
        ]
      : []),
  ];
  const who = accessWords(access);
  return (
    <MenuButton
      triggerClass="account"
      label="Account"
      entries={entries}
      head={
        <>
          <span class="t-strong">
            Owner{nonEmpty(program) ? ` of ${program}` : ""}
          </span>
          <span class="t-meta">{who}</span>
        </>
      }
      trigger={<AccountLabel name="Owner" sub={who} />}
    />
  );
}
