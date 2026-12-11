import { ChoiceCards, Setting } from '../design/index.ts';
import { setMode, useMode, useSystemScheme, type Mode } from '../lib/theme.ts';

/**
 * A miniature of this UI in one scheme: the sidebar with its current item, a
 * title, a card with lines of text, and the accent. It is drawn with the real
 * tokens under a fixed color-scheme, so it shows exactly what the choice gives.
 */
function Miniature({ scheme }: { scheme: 'light' | 'dark' }) {
  return (
    <span class={`mini mini--${scheme}`}>
      <span class="mini__side">
        <span class="mini__brand" />
        <span class="mini__nav mini__nav--on" />
        <span class="mini__nav" />
        <span class="mini__nav" />
      </span>
      <span class="mini__main">
        <span class="mini__title" />
        <span class="mini__card">
          <span class="mini__line" />
          <span class="mini__line mini__line--short" />
          <span class="mini__dot" />
        </span>
      </span>
    </span>
  );
}

/** This browser's color mode, an island: only this browser knows it. */
export function Appearance() {
  const mode = useMode();
  const system = useSystemScheme();
  return (
    <section class="settings__section" aria-labelledby="settings-appearance">
      <h2 id="settings-appearance">Appearance</h2>
      <div class="settings-group">
        <Setting name="Color mode" hint={<>For this browser only. System follows your device{system ? <>, which is set to {system} now</> : null}.</>}>
          <ChoiceCards<Mode> label="Color mode" value={mode} onChange={setMode} items={[
            { key: 'system', label: 'System', icon: 'system', preview: <span class="mini-split"><Miniature scheme="light" /><Miniature scheme="dark" /></span> },
            { key: 'light', label: 'Light', icon: 'light', preview: <Miniature scheme="light" /> },
            { key: 'dark', label: 'Dark', icon: 'dark', preview: <Miniature scheme="dark" /> },
          ]} />
        </Setting>
      </div>
    </section>
  );
}
