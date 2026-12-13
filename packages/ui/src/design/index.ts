// The design system's components. Their styles sit beside them, one file
// each, gathered in cascade layers by system.css, which the page imports
// once. Nothing here reads the program or the host: every component takes
// what it shows as props, so the system moves with the UI wherever it runs.
export { cx } from "./cx.ts";
export { hueStyle, INK, type Hue } from "./hue.ts";
export {
  Stack,
  Cluster,
  Page,
  Section,
  SectionHead,
  Columns,
  Split,
  Actions,
  type Space,
} from "./Layout.tsx";
export { Sidebar, SidebarSection, SidebarNote, SidebarFoot } from "./Shell.tsx";
export { ViewBar } from "./ViewBar.tsx";
export { Icon, type IconName } from "./Icon.tsx";
export { Button, IconButton, LinkButton } from "./Button.tsx";
export { Name, Sha, Link } from "./Name.tsx";
export { Badge, type BadgeTone } from "./Badge.tsx";
export {
  Mark,
  Swatch,
  StatusDot,
  type MarkShape,
  type MarkTone,
} from "./Mark.tsx";
export { Card, CardBody, CardBar, CardScroll } from "./Card.tsx";
export {
  List,
  ListRow,
  ListDay,
  ListFoot,
  Entry,
  PartHead,
  type Density,
} from "./List.tsx";
export { Tabs, type TabItem } from "./Tabs.tsx";
export { Segmented, SegmentedLinks, type Segment } from "./Segmented.tsx";
export { Field, TextArea, Select, TextInput, Search } from "./Field.tsx";
export {
  MenuButton,
  MenuPanel,
  AccountLabel,
  type MenuEntry,
} from "./Menu.tsx";
export { Avatar } from "./Avatar.tsx";
export { NavList, type NavItem } from "./NavList.tsx";
export { ChoiceCards, type ChoiceCard } from "./ChoiceCards.tsx";
export { Dialog, DialogPanel } from "./Dialog.tsx";
export { Callout } from "./Callout.tsx";
export { Empty } from "./Empty.tsx";
export { Meter, MeterBar, Key, Figures, Figure } from "./Meter.tsx";
export { Disclosure, CodeBlock } from "./Disclosure.tsx";
export { Expandable } from "./Expandable.tsx";
export { RichText, InlineText } from "./RichText.tsx";
export {
  Time,
  ClockContext,
  formatTime,
  dayLabel,
  type Clock,
  type TimeStyle,
} from "./Time.tsx";
export { Composer, ComposerNote } from "./Composer.tsx";
export { Setting, SettingsGroup } from "./Setting.tsx";
export {
  Conversation,
  TurnText,
  TurnBubble,
  TurnEvent,
  TurnTime,
  TurnStatus,
  TurnMore,
  TurnTool,
} from "./Conversation.tsx";
export { Rail, RailItem } from "./Rail.tsx";
export { AgentRow, Doing, Lane } from "./AgentRow.tsx";
export { Miniature } from "./Miniature.tsx";
